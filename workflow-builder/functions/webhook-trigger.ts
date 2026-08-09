// ============================================================================
// webhookTrigger — Hasura Action Handler
// ============================================================================
// Inbound webhook endpoint that external systems call to start a workflow run.
// Validates the workflow has an active webhook trigger before proceeding.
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
    const { workflow_id, payload } = req.body.input || req.body;
    const userId = req.body.session_variables?.['x-hasura-user-id'];

    if (!workflow_id) {
      return res.status(400).json({ message: 'workflow_id is required' });
    }

    // Verify workflow has an active webhook trigger
    const triggerData = await adminGraphQL(
      `query CheckWebhookTrigger($workflow_id: uuid!) {
        workflow_triggers(where: {
          workflow_id: { _eq: $workflow_id },
          trigger_type: { _eq: "webhook" },
          is_active: { _eq: true }
        }) {
          id
          config
        }
      }`,
      { workflow_id }
    );

    if (!triggerData.workflow_triggers?.length) {
      return res.status(400).json({ message: 'No active webhook trigger found for this workflow' });
    }

    const orgId = await getWorkflowOrgId(workflow_id);
    if (!orgId) {
      return res.status(404).json({ message: 'Workflow not found' });
    }

    // Check quota
    const quota = await checkAndUpdateQuota(orgId);
    if (!quota.allowed) {
      return res.status(429).json({ message: 'Quota exhausted' });
    }

    // Fetch workflow steps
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
    if (!workflow || !workflow.is_active) {
      return res.status(400).json({ message: 'Workflow not found or disabled' });
    }

    // Create run
    const runData = await adminGraphQL(
      `mutation CreateRun($workflow_id: uuid!, $trigger_type: String!) {
        insert_workflow_runs_one(object: {
          workflow_id: $workflow_id,
          triggered_by: ${userId ? `"${userId}"` : 'null'},
          trigger_type: $trigger_type,
          status: "running",
          started_at: "now()"
        }) { id }
      }`,
      { workflow_id, trigger_type: 'webhook' }
    );

    const runId = runData.insert_workflow_runs_one.id;

    // Create step runs
    const stepRunObjects = workflow.steps.map((step: { id: string; step_order: number }) => ({
      workflow_run_id: runId,
      workflow_step_id: step.id,
      step_order: step.step_order,
      status: 'pending',
    }));

    await adminGraphQL(
      `mutation CreateStepRuns($objects: [step_runs_insert_input!]!) {
        insert_step_runs(objects: $objects) { returning { id } }
      }`,
      { objects: stepRunObjects }
    );

    // Execute in background
    executeWebhookSteps(runId, orgId, workflow.steps, payload).catch(console.error);

    return res.status(200).json({
      workflow_run_id: runId,
      status: 'running',
      message: `Workflow "${workflow.name}" triggered via webhook.`,
    });

  } catch (err: unknown) {
    console.error('webhookTrigger error:', err);
    return res.status(500).json({
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}

async function executeWebhookSteps(
  runId: string,
  orgId: string,
  steps: Array<{ id: string; step_order: number; step_type: string; config: Record<string, unknown> }>,
  webhookPayload: unknown
) {
  let prevOutput: unknown = webhookPayload || null;
  let skipRemaining = false;

  for (const step of steps) {
    if (skipRemaining) {
      await updateStepRun(runId, step.id, { status: 'skipped', started_at: new Date().toISOString(), completed_at: new Date().toISOString() });
      continue;
    }

    await updateStepRun(runId, step.id, { status: 'running', started_at: new Date().toISOString(), input: { prev_output: prevOutput } });

    try {
      if (step.step_type === 'approval_gate') {
        await updateStepRun(runId, step.id, { status: 'paused' });
        await adminGraphQL(`mutation PauseRun($id: uuid!) { update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "paused" }) { id } }`, { id: runId });
        return;
      }

      const { result, error, attempts } = await withRetry(async () => {
        switch (step.step_type) {
          case 'llm_call': return await executeLLMCall(step.config, prevOutput);
          case 'http_request': return await executeHTTPRequest(step.config, prevOutput);
          case 'db_write': return await executeDBWrite(step.config, prevOutput);
          case 'notify': return await executeNotify(step.config, prevOutput);
          case 'conditional_branch': {
            const { result: r, evaluation } = evaluateConditionalBranch(step.config, prevOutput);
            if (!r) skipRemaining = true;
            return { branch_result: r, evaluation };
          }
          default: return {};
        }
      }, 2);

      if (error) throw new Error(error);
      prevOutput = result;
      await updateStepRun(runId, step.id, { status: 'completed', output: result || {}, attempt_count: attempts, completed_at: new Date().toISOString() });

    } catch (err: unknown) {
      await updateStepRun(runId, step.id, { status: 'failed', error: err instanceof Error ? err.message : String(err), completed_at: new Date().toISOString() });
      await adminGraphQL(`mutation FailRun($id: uuid!) { update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "failed", completed_at: "now()" }) { id } }`, { id: runId });
      return;
    }
  }

  await adminGraphQL(`mutation CompleteRun($id: uuid!) { update_workflow_runs_by_pk(pk_columns: { id: $id }, _set: { status: "completed", completed_at: "now()" }) { id } }`, { id: runId });
  await incrementQuota(orgId);
}

async function updateStepRun(runId: string, stepId: string, updates: Record<string, unknown>) {
  const data = await adminGraphQL(
    `query GetStepRunId($run_id: uuid!, $step_id: uuid!) { step_runs(where: { workflow_run_id: { _eq: $run_id }, workflow_step_id: { _eq: $step_id } }) { id } }`,
    { run_id: runId, step_id: stepId }
  );
  const id = data.step_runs?.[0]?.id;
  if (!id) return;
  await adminGraphQL(`mutation UpdateStepRun($id: uuid!, $updates: step_runs_set_input!) { update_step_runs_by_pk(pk_columns: { id: $id }, _set: $updates) { id } }`, { id, updates });
}
