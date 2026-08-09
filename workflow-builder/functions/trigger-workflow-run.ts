// ============================================================================
// triggerWorkflowRun — Hasura Action Handler
// ============================================================================
// Core orchestration engine. Validates permissions, checks quota, creates
// a workflow_run, then executes steps in order. On approval_gate, pauses
// the run and stops.
// ============================================================================

import { Request, Response } from 'express';
import {
  adminGraphQL,
  getUserOrgRole,
  getWorkflowOrgId,
  checkAndUpdateQuota,
  incrementQuota,
  withRetry,
  executeLLMCall,
  executeHTTPRequest,
  executeDBWrite,
  executeNotify,
  evaluateConditionalBranch,
} from './_utils';

export default async function handler(req: Request, res: Response) {
  try {
    const { workflow_id } = req.body.input;
    const userId = req.body.session_variables?.['x-hasura-user-id'];

    if (!userId) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (!workflow_id) {
      return res.status(400).json({ message: 'workflow_id is required' });
    }

    // 1. Get workflow and org
    const orgId = await getWorkflowOrgId(workflow_id);
    if (!orgId) {
      return res.status(404).json({ message: 'Workflow not found' });
    }

    // 2. Verify caller is owner/editor in this org (Layer 1)
    const role = await getUserOrgRole(userId, orgId);
    if (!role || role === 'viewer') {
      return res.status(403).json({
        message: 'Permission denied. Only owners and editors can trigger workflow runs.',
      });
    }

    // 3. Check quota
    const quota = await checkAndUpdateQuota(orgId);
    if (!quota.allowed) {
      return res.status(429).json({
        message: `Quota exhausted. Used ${quota.quota_used}/${quota.quota_limit} runs this period.`,
      });
    }

    // 4. Get workflow steps
    const wfData = await adminGraphQL(
      `query GetWorkflowSteps($id: uuid!) {
        workflows_by_pk(id: $id) {
          id
          name
          is_active
          steps(order_by: { step_order: asc }) {
            id
            step_order
            step_type
            config
          }
        }
      }`,
      { id: workflow_id }
    );

    const workflow = wfData.workflows_by_pk;
    if (!workflow) {
      return res.status(404).json({ message: 'Workflow not found' });
    }

    if (!workflow.is_active) {
      return res.status(400).json({ message: 'Workflow is disabled' });
    }

    const steps = workflow.steps || [];
    if (steps.length === 0) {
      return res.status(400).json({ message: 'Workflow has no steps' });
    }

    // 5. Create workflow_run
    const runData = await adminGraphQL(
      `mutation CreateRun($workflow_id: uuid!, $triggered_by: uuid!, $trigger_type: String!) {
        insert_workflow_runs_one(object: {
          workflow_id: $workflow_id,
          triggered_by: $triggered_by,
          trigger_type: $trigger_type,
          status: "running",
          started_at: "now()"
        }) {
          id
        }
      }`,
      { workflow_id, triggered_by: userId, trigger_type: 'manual' }
    );

    const runId = runData.insert_workflow_runs_one.id;

    // 6. Create step_runs for all steps (initially pending)
    const stepRunObjects = steps.map((step: { id: string; step_order: number }) => ({
      workflow_run_id: runId,
      workflow_step_id: step.id,
      step_order: step.step_order,
      status: 'pending',
    }));

    await adminGraphQL(
      `mutation CreateStepRuns($objects: [step_runs_insert_input!]!) {
        insert_step_runs(objects: $objects) {
          returning { id workflow_step_id step_order }
        }
      }`,
      { objects: stepRunObjects }
    );

    // Start executing steps in background (don't block the response)
    executeStepsInBackground(runId, workflow_id, orgId, steps, role).catch(console.error);

    return res.status(200).json({
      workflow_run_id: runId,
      status: 'running',
      message: `Workflow "${workflow.name}" started with ${steps.length} steps.`,
    });

  } catch (err: unknown) {
    console.error('triggerWorkflowRun error:', err);
    return res.status(500).json({
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}

// --- Background Step Execution ---
async function executeStepsInBackground(
  runId: string,
  workflowId: string,
  orgId: string,
  steps: Array<{ id: string; step_order: number; step_type: string; config: Record<string, unknown> }>,
  creatorRole: string
) {
  let prevOutput: unknown = null;
  let skipRemaining = false;

  for (const step of steps) {
    if (skipRemaining) {
      // Mark remaining steps as skipped
      await updateStepRunByStepId(runId, step.id, {
        status: 'skipped',
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      });
      continue;
    }

    // Update step to running
    await updateStepRunByStepId(runId, step.id, {
      status: 'running',
      started_at: new Date().toISOString(),
      input: prevOutput ? { prev_output: prevOutput } : {},
      attempt_count: 0,
    });

    try {
      // Layer 2 check: restricted steps need owner
      if (['db_write', 'notify'].includes(step.step_type) && creatorRole !== 'owner') {
        throw new Error(`Step type "${step.step_type}" requires owner role`);
      }

      if (step.step_type === 'approval_gate') {
        // Pause the run
        await updateStepRunByStepId(runId, step.id, {
          status: 'paused',
        });
        await adminGraphQL(
          `mutation PauseRun($id: uuid!) {
            update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "paused" }) { id }
          }`,
          { id: runId }
        );
        // Stop execution — will be resumed by approveStep
        return;
      }

      // Execute step with retry
      let stepResult: unknown;
      const { result, error, attempts } = await withRetry(async () => {
        switch (step.step_type) {
          case 'llm_call':
            return await executeLLMCall(step.config, prevOutput);
          case 'http_request':
            return await executeHTTPRequest(step.config, prevOutput);
          case 'db_write':
            return await executeDBWrite(step.config, prevOutput);
          case 'notify':
            return await executeNotify(step.config, prevOutput);
          case 'conditional_branch': {
            const { result: branchResult, evaluation } = evaluateConditionalBranch(step.config, prevOutput);
            if (!branchResult) {
              skipRemaining = true;
            }
            return { branch_result: branchResult, evaluation };
          }
          default:
            return { message: `Unknown step type: ${step.step_type}` };
        }
      }, 2);

      if (error) {
        throw new Error(error);
      }

      stepResult = result;
      prevOutput = stepResult;

      // Update step to completed
      await updateStepRunByStepId(runId, step.id, {
        status: 'completed',
        output: stepResult || {},
        attempt_count: attempts,
        completed_at: new Date().toISOString(),
      });

    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      await updateStepRunByStepId(runId, step.id, {
        status: 'failed',
        error: errorMsg,
        completed_at: new Date().toISOString(),
      });

      // Fail the entire run
      await adminGraphQL(
        `mutation FailRun($id: uuid!) {
          update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "failed", completed_at: "now()" }) { id }
        }`,
        { id: runId }
      );
      return;
    }
  }

  // All steps completed successfully
  await adminGraphQL(
    `mutation CompleteRun($id: uuid!) {
      update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "completed", completed_at: "now()" }) { id }
    }`,
    { id: runId }
  );

  // Increment quota
  await incrementQuota(orgId);
}

// --- Helper: Update step_run by workflow_step_id ---
async function updateStepRunByStepId(
  runId: string,
  stepId: string,
  updates: Record<string, unknown>
) {
  const setClause = Object.entries(updates)
    .map(([key, val]) => {
      if (typeof val === 'object' && val !== null) {
        return `${key}: ${JSON.stringify(JSON.stringify(val))}`;
      }
      if (typeof val === 'number') return `${key}: ${val}`;
      return `${key}: "${val}"`;
    })
    .join(', ');

  // Use a simpler approach: fetch the step_run ID first, then update
  const data = await adminGraphQL(
    `query GetStepRunId($run_id: uuid!, $step_id: uuid!) {
      step_runs(where: { workflow_run_id: { _eq: $run_id }, workflow_step_id: { _eq: $step_id } }) {
        id
      }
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
