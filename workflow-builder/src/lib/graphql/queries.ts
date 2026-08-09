// ============================================================================
// GraphQL Queries
// ============================================================================

// Get all workflows for an organization with steps, triggers, and latest run
export const GET_ORG_WORKFLOWS = `
  query GetOrgWorkflows($org_id: uuid!) {
    workflows(
      where: { org_id: { _eq: $org_id } }
      order_by: { updated_at: desc }
    ) {
      id
      name
      description
      is_active
      created_at
      updated_at
      steps(order_by: { step_order: asc }) {
        id
        step_order
        step_type
        config
      }
      triggers {
        id
        trigger_type
        config
        is_active
      }
      runs(limit: 1, order_by: { created_at: desc }) {
        id
        status
        trigger_type
        started_at
        completed_at
      }
    }
  }
`;

// Get a single workflow with full details
export const GET_WORKFLOW = `
  query GetWorkflow($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      org_id
      name
      description
      is_active
      created_by
      created_at
      updated_at
      org {
        id
        name
        quota_limit
        quota_used
      }
      steps(order_by: { step_order: asc }) {
        id
        step_order
        step_type
        config
      }
      triggers {
        id
        trigger_type
        config
        is_active
      }
      runs(order_by: { created_at: desc }, limit: 10) {
        id
        status
        trigger_type
        triggered_by
        started_at
        completed_at
        created_at
        step_runs(order_by: { step_order: asc }) {
          id
          workflow_run_id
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
            step_type
            config
          }
        }
      }
    }
  }
`;

// Get user's org memberships
export const GET_USER_MEMBERSHIPS = `
  query GetUserMemberships($user_id: uuid!) {
    org_members(where: { user_id: { _eq: $user_id } }) {
      id
      role
      org_id
      created_at
      org {
        id
        name
        quota_limit
        quota_used
        quota_period_month
        quota_period_year
        created_at
      }
    }
  }
`;

// Get org members
export const GET_ORG_MEMBERS = `
  query GetOrgMembers($org_id: uuid!) {
    org_members(where: { org_id: { _eq: $org_id } }) {
      id
      user_id
      role
      created_at
    }
  }
`;

// Get org usage stats
export const GET_ORG_USAGE_STATS = `
  query GetOrgUsageStats($org_id: uuid!) {
    org_usage_stats(where: { org_id: { _eq: $org_id } }) {
      org_id
      org_name
      quota_limit
      quota_used
      quota_remaining
      avg_run_duration_seconds
      total_runs_this_month
      successful_runs_this_month
      failed_runs_this_month
    }
  }
`;

// Get workflow run details
export const GET_WORKFLOW_RUN = `
  query GetWorkflowRun($id: uuid!) {
    workflow_runs_by_pk(id: $id) {
      id
      workflow_id
      triggered_by
      trigger_type
      status
      started_at
      completed_at
      created_at
      workflow {
        id
        name
        org_id
      }
      step_runs(order_by: { step_order: asc }) {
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
  }
`;
