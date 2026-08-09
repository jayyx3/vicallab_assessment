// ============================================================================
// approveStep — Hasura Action Handler
// ============================================================================
// Checks the approver's role (Layer 2 enforcement), then resumes the
// paused workflow run by continuing step execution.
// ============================================================================

import { Request, Response } from 'express';
import {
  adminGraphQL,
  getUserOrgRole,
  getStepRunInfo,
  withRetry,
  executeLLMCall,
  executeHTTPRequest,
  executeDBWrite,
  executeNotify,
  evaluateConditionalBranch,
  incrementQuota,
} from './_utils';

export default async function handler(req: Request, res: Response) {
  try {
    const { step_run_id } = req.body.input;
    const userId = req.body.session_variables?.['x-hasura-user-id'];

    if (!userId) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (!step_run_id) {
      return res.status(400).json({ message: 'step_run_id is required' });
    }

    // 1. Get step run info
    const stepRunInfo = await getStepRunInfo(step_run_id);
    if (!stepRunInfo) {
      return res.status(404).json({ message: 'Step run not found' });
    }

    if (stepRunInfo.status !== 'paused') {
      return res.status(400).json({ message: 'This step is not in paused state' });
    }

    if (stepRunInfo.step?.step_type !== 'approval_gate') {
      return res.status(400).json({ message: 'This step is not an approval gate' });
    }

    const orgId = stepRunInfo.step?.workflow?.org_id;
    if (!orgId) {
      return res.status(500).json({ message: 'Could not determine organization' });
    }

    // 2. Layer 2: Verify approver is owner/editor in this org
    const role = await getUserOrgRole(userId, orgId);
    if (!role || role === 'viewer') {
      return res.status(403).json({
        message: 'Permission denied. Only owners and editors can approve steps.',
      });
    }

    const requiredRole = (stepRunInfo.step?.config as Record<string, unknown>)?.required_role || 'editor';
    if (requiredRole === 'owner' && role !== 'owner') {
      return res.status(403).json({
        message: 'This approval gate requires owner role.',
      });
    }

    // 3. Update step_run: mark as completed with approval info
    await adminGraphQL(
      `mutation ApproveStepRun($id: uuid!, $approved_by: uuid!) {
        update_step_runs_by_pk(
          pk_columns: { id: $id },
          _set: {
            status: "completed",
            approved_by: $approved_by,
            approved_at: "now()",
            completed_at: "now()"
          }
        ) { id }
      }`,
      { id: step_run_id, approved_by: userId }
    );

    // 4. Resume the run — update status to running
    const runId = stepRunInfo.workflow_run_id;
    await adminGraphQL(
      `mutation ResumeRun($id: uuid!) {
        update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "running" }) { id }
      }`,
      { id: runId }
    );

    // 5. Continue executing remaining steps in background
    const workflowId = stepRunInfo.step?.workflow?.id;
    resumeStepsInBackground(runId, workflowId, orgId, stepRunInfo.step_order, role).catch(console.error);

    return res.status(200).json({
      success: true,
      message: 'Step approved. Workflow execution resumed.',
      workflow_run_id: runId,
    });

  } catch (err: unknown) {
    console.error('approveStep error:', err);
    return res.status(500).json({
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}

// --- Resume Step Execution from where it left off ---
async function resumeStepsInBackground(
  runId: string,
  workflowId: string,
  orgId: string,
  approvedStepOrder: number,
  approverRole: string
) {
  // Fetch remaining steps after the approved one
  const data = await adminGraphQL(
    `query GetRemainingSteps($workflow_id: uuid!, $step_order: Int!) {
      workflow_steps(
        where: { workflow_id: { _eq: $workflow_id }, step_order: { _gt: $step_order } },
        order_by: { step_order: asc }
      ) {
        id
        step_order
        step_type
        config
      }
    }`,
    { workflow_id: workflowId, step_order: approvedStepOrder }
  );

  const steps = data.workflow_steps || [];

  // Get the output from the last completed step as context
  const lastOutputData = await adminGraphQL(
    `query GetLastOutput($run_id: uuid!, $step_order: Int!) {
      step_runs(
        where: { workflow_run_id: { _eq: $run_id }, step_order: { _lte: $step_order }, status: { _eq: "completed" } },
        order_by: { step_order: desc },
        limit: 1
      ) {
        output
      }
    }`,
    { run_id: runId, step_order: approvedStepOrder }
  );

  let prevOutput = lastOutputData.step_runs?.[0]?.output || null;
  let skipRemaining = false;

  for (const step of steps) {
    if (skipRemaining) {
      await updateStepRunByStepId(runId, step.id, {
        status: 'skipped',
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      });
      continue;
    }

    await updateStepRunByStepId(runId, step.id, {
      status: 'running',
      started_at: new Date().toISOString(),
      input: prevOutput ? { prev_output: prevOutput } : {},
      attempt_count: 0,
    });

    try {
      if (['db_write', 'notify'].includes(step.step_type) && approverRole !== 'owner') {
        throw new Error(`Step type "${step.step_type}" requires owner role`);
      }

      if (step.step_type === 'approval_gate') {
        await updateStepRunByStepId(runId, step.id, { status: 'paused' });
        await adminGraphQL(
          `mutation PauseRun($id: uuid!) {
            update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "paused" }) { id }
          }`,
          { id: runId }
        );
        return;
      }

      const { result, error, attempts } = await withRetry(async () => {
        switch (step.step_type) {
          case 'llm_call': return await executeLLMCall(step.config, prevOutput);
          case 'http_request': return await executeHTTPRequest(step.config, prevOutput);
          case 'db_write': return await executeDBWrite(step.config, prevOutput);
          case 'notify': return await executeNotify(step.config, prevOutput);
          case 'conditional_branch': {
            const { result: branchResult, evaluation } = evaluateConditionalBranch(step.config, prevOutput);
            if (!branchResult) skipRemaining = true;
            return { branch_result: branchResult, evaluation };
          }
          default: return { message: `Unknown step type: ${step.step_type}` };
        }
      }, 2);

      if (error) throw new Error(error);

      prevOutput = result;
      await updateStepRunByStepId(runId, step.id, {
        status: 'completed',
        output: result || {},
        attempt_count: attempts,
        completed_at: new Date().toISOString(),
      });

    } catch (err: unknown) {
      await updateStepRunByStepId(runId, step.id, {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
        completed_at: new Date().toISOString(),
      });
      await adminGraphQL(
        `mutation FailRun($id: uuid!) {
          update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "failed", completed_at: "now()" }) { id }
        }`,
        { id: runId }
      );
      return;
    }
  }

  await adminGraphQL(
    `mutation CompleteRun($id: uuid!) {
      update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "completed", completed_at: "now()" }) { id }
    }`,
    { id: runId }
  );

  await incrementQuota(orgId);
}

async function updateStepRunByStepId(runId: string, stepId: string, updates: Record<string, unknown>) {
  const data = await adminGraphQL(
    `query GetStepRunId($run_id: uuid!, $step_id: uuid!) {
      step_runs(where: { workflow_run_id: { _eq: $run_id }, workflow_step_id: { _eq: $step_id } }) { id }
    }`,
    { run_id: runId, step_id: stepId }
  );
  const stepRunId = data.step_runs?.[0]?.id;
  if (!stepRunId) return;

  await adminGraphQL(
    `mutation UpdateStepRun($id: uuid!, $updates: step_runs_set_input!) {
      update_step_runs_by_pk(pk_columns: { id: $id }, _set: $updates) { id }
    }`,
    { id: stepRunId, updates }
  );
}
