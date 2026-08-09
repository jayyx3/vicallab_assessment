# Design Write-Up — AI Agent Workflow Builder

## Schema Reasoning

The schema is built around **multi-tenancy** with organizations as the top-level tenant boundary:

- **`organizations`** holds quota tracking (usage counter + period) directly on the table rather than in a separate billing table, since this is the only quota dimension needed.
- **`org_members`** is the junction table with a `UNIQUE(org_id, user_id)` constraint. The `role` column uses a CHECK constraint for `owner|editor|viewer` instead of a separate roles table because the role set is fixed and small.
- **`workflows`** belong to an org via `org_id`. This single FK is the root of every permission chain.
- **`workflow_steps`** uses `step_order INTEGER` (with a unique constraint on `(workflow_id, step_order)`) for sequential execution ordering. JSONB `config` stores type-specific configuration because each step type (LLM, HTTP, branch, etc.) has a different shape.
- **`workflow_triggers`** is a separate table (not a column on workflows) because a workflow can have **multiple triggers simultaneously** (e.g., manual + webhook + scheduled).
- **`workflow_runs`** tracks each execution with a status enum that explicitly includes `paused` for the approval-gate scenario.
- **`step_runs`** mirrors `workflow_steps` for each run, with `input`, `output`, `error`, and `attempt_count` for retry tracking. The `approved_by`/`approved_at` fields create an audit trail for approval gates.
- **`org_usage_stats`** is a PostgreSQL VIEW (not a table) that computes aggregations on-the-fly: average run duration, monthly counts, and success/fail rates. Tracked in Hasura as a view with read permissions.

## Two Permission Layers

### Layer 1 — Row-Level Org Scoping (Hasura Permissions)

Every table's `SELECT`, `INSERT`, `UPDATE`, and `DELETE` permissions are configured in Hasura with a filter that **traverses through `org_members`** to verify the requesting user belongs to the data's organization. For example, the workflow SELECT permission filter is:

```json
{
  "org": {
    "members": {
      "user_id": { "_eq": "X-Hasura-User-Id" }
    }
  }
}
```

This means an editor in Org A **cannot see, query, or modify** any workflow, step, run, or member belonging to Org B — even if they guess the UUID and send a direct GraphQL query. Hasura enforces this at the database query level before any data is returned.

Role-based restrictions (owner vs. editor vs. viewer) are layered on top:
- **Viewers** can `SELECT` only — no inserts, updates, deletes, or run triggers
- **Editors** can CRUD workflows/steps but cannot manage org members
- **Owners** have full control

### Layer 2 — Step-Level Gating (Action Handler Code)

Certain operations **cannot be expressed as database permissions** because they require runtime logic:

1. **Restricted step types**: Adding a `db_write`, `notify` step, or `webhook` trigger requires the workflow creator to have the `owner` role. The `triggerWorkflowRun` Action handler checks this before executing each step.

2. **Approval gate authorization**: When someone calls `approveStep(step_run_id)`, the handler:
   - Looks up the step_run → workflow_run → workflow → org_id chain
   - Queries `org_members` to verify the caller is owner/editor in that org
   - Checks the approval gate's `required_role` config (some gates require owner-only)
   - Only then marks the step as approved and resumes execution

This **must** be in code because it's a mid-execution decision: the handler needs to both validate permissions AND orchestrate the resumption of remaining steps. A simple Hasura row permission can't do both.

## Approval-Gate Pause/Resume Implementation

The approval gate is implemented as a **two-phase execution pattern**:

**Phase 1 — Pause (in `triggerWorkflowRun`)**:
1. The orchestration engine iterates through steps sequentially
2. When it encounters an `approval_gate` step, it:
   - Sets `step_runs.status = 'paused'` for that step
   - Sets `workflow_runs.status = 'paused'` for the entire run
   - **Stops the execution loop** (returns from the function)
3. The frontend subscription sees the status change to `paused` in real-time

**Phase 2 — Resume (in `approveStep`)**:
1. User clicks "Approve" → calls the `approveStep` Action
2. Handler validates permissions (Layer 2)
3. Sets the step_run to `completed` with `approved_by` and `approved_at`
4. Sets the workflow_run back to `running`
5. Queries remaining steps (those with `step_order > approved_step_order`)
6. Continues executing from where it left off, passing the last completed step's output forward

This design ensures:
- The run is **truly paused** (no polling, no timeout) until explicitly approved
- The subscription reflects the paused state in real-time
- The approval creates an **audit trail** (who approved, when)
- Cross-org users cannot approve (Layer 2 check in the handler)
