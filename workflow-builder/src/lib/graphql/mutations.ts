// ============================================================================
// GraphQL Mutations
// ============================================================================

// Create a new organization
export const CREATE_ORGANIZATION = `
  mutation CreateOrganization($name: String!, $quota_limit: Int!) {
    insert_organizations_one(object: {
      name: $name,
      quota_limit: $quota_limit
    }) {
      id
      name
    }
  }
`;

// Add a member to an organization
export const ADD_ORG_MEMBER = `
  mutation AddOrgMember($org_id: uuid!, $user_id: uuid!, $role: String!) {
    insert_org_members_one(object: {
      org_id: $org_id,
      user_id: $user_id,
      role: $role
    }) {
      id
      org_id
      user_id
      role
    }
  }
`;

// Update member role
export const UPDATE_MEMBER_ROLE = `
  mutation UpdateMemberRole($id: uuid!, $role: String!) {
    update_org_members_by_pk(pk_columns: { id: $id }, _set: { role: $role }) {
      id
      role
    }
  }
`;

// Remove a member
export const REMOVE_ORG_MEMBER = `
  mutation RemoveOrgMember($id: uuid!) {
    delete_org_members_by_pk(id: $id) {
      id
    }
  }
`;

// Create a workflow
export const CREATE_WORKFLOW = `
  mutation CreateWorkflow($org_id: uuid!, $name: String!, $description: String) {
    insert_workflows_one(object: {
      org_id: $org_id,
      name: $name,
      description: $description
    }) {
      id
      name
    }
  }
`;

// Update a workflow
export const UPDATE_WORKFLOW = `
  mutation UpdateWorkflow($id: uuid!, $name: String!, $description: String, $is_active: Boolean) {
    update_workflows_by_pk(
      pk_columns: { id: $id },
      _set: { name: $name, description: $description, is_active: $is_active }
    ) {
      id
      name
      description
      is_active
    }
  }
`;

// Delete a workflow
export const DELETE_WORKFLOW = `
  mutation DeleteWorkflow($id: uuid!) {
    delete_workflows_by_pk(id: $id) {
      id
    }
  }
`;

// Save workflow steps (delete all then re-insert)
export const DELETE_WORKFLOW_STEPS = `
  mutation DeleteWorkflowSteps($workflow_id: uuid!) {
    delete_workflow_steps(where: { workflow_id: { _eq: $workflow_id } }) {
      affected_rows
    }
  }
`;

export const INSERT_WORKFLOW_STEPS = `
  mutation InsertWorkflowSteps($objects: [workflow_steps_insert_input!]!) {
    insert_workflow_steps(objects: $objects) {
      returning {
        id
        step_order
        step_type
        config
      }
    }
  }
`;

// Save workflow triggers (delete all then re-insert)
export const DELETE_WORKFLOW_TRIGGERS = `
  mutation DeleteWorkflowTriggers($workflow_id: uuid!) {
    delete_workflow_triggers(where: { workflow_id: { _eq: $workflow_id } }) {
      affected_rows
    }
  }
`;

export const INSERT_WORKFLOW_TRIGGERS = `
  mutation InsertWorkflowTriggers($objects: [workflow_triggers_insert_input!]!) {
    insert_workflow_triggers(objects: $objects) {
      returning {
        id
        trigger_type
        config
        is_active
      }
    }
  }
`;

// Trigger workflow run (via Hasura Action)
export const TRIGGER_WORKFLOW_RUN = `
  mutation TriggerWorkflowRun($workflow_id: uuid!) {
    triggerWorkflowRun(workflow_id: $workflow_id) {
      workflow_run_id
      status
      message
    }
  }
`;

// Approve step (via Hasura Action)
export const APPROVE_STEP = `
  mutation ApproveStep($step_run_id: uuid!) {
    approveStep(step_run_id: $step_run_id) {
      success
      message
      workflow_run_id
    }
  }
`;

// Webhook trigger (via Hasura Action)
export const WEBHOOK_TRIGGER = `
  mutation WebhookTrigger($workflow_id: uuid!, $payload: jsonb) {
    webhookTrigger(workflow_id: $workflow_id, payload: $payload) {
      workflow_run_id
      status
      message
    }
  }
`;
