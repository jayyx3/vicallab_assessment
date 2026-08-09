// ============================================================================
// GraphQL Subscriptions
// ============================================================================

// Live step-by-step progress for a workflow run
export const SUBSCRIBE_STEP_RUNS = `
  subscription WatchStepRuns($workflow_run_id: uuid!) {
    step_runs(
      where: { workflow_run_id: { _eq: $workflow_run_id } }
      order_by: { step_order: asc }
    ) {
      id
      workflow_step_id
      step_order
      status
      input
      output
      error
      attempt_count
      approved_by
      approved_at
      started_at
      completed_at
      step {
        id
        step_type
        config
        step_order
      }
    }
  }
`;

// Live workflow run status
export const SUBSCRIBE_WORKFLOW_RUN = `
  subscription WatchWorkflowRun($id: uuid!) {
    workflow_runs_by_pk(id: $id) {
      id
      status
      started_at
      completed_at
      step_runs(order_by: { step_order: asc }) {
        id
        step_order
        status
        input
        output
        error
        attempt_count
        approved_by
        approved_at
        started_at
        completed_at
        step {
          id
          step_type
          config
        }
      }
    }
  }
`;

// Live workflow list updates for an org
export const SUBSCRIBE_ORG_WORKFLOWS = `
  subscription WatchOrgWorkflows($org_id: uuid!) {
    workflows(
      where: { org_id: { _eq: $org_id } }
      order_by: { updated_at: desc }
    ) {
      id
      name
      description
      is_active
      updated_at
      runs(limit: 1, order_by: { created_at: desc }) {
        id
        status
        started_at
      }
    }
  }
`;
