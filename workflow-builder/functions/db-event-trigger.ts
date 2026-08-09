// ============================================================================
// dbEventTrigger — Hasura Event Trigger Handler
// ============================================================================
// Called when a row is inserted/updated/deleted in a watched table.
// Finds workflows with matching db_event triggers and starts them.
// ============================================================================

import { Request, Response } from 'express';
import { adminGraphQL } from './_utils';

export default async function handler(req: Request, res: Response) {
  try {
    // Hasura Event Trigger payload
    const { event, table } = req.body;
    const tableName = table?.name || 'unknown';
    const operation = event?.op || 'INSERT';
    const newData = event?.data?.new || {};
    const oldData = event?.data?.old || {};

    console.log(`DB Event: ${operation} on ${tableName}`, JSON.stringify(newData));

    // Find workflows with active db_event triggers matching this table
    const data = await adminGraphQL(
      `query GetDBEventTriggers {
        workflow_triggers(where: {
          trigger_type: { _eq: "db_event" },
          is_active: { _eq: true }
        }) {
          id
          workflow_id
          config
          workflow {
            id
            name
            is_active
            org_id
          }
        }
      }`
    );

    const triggers = data.workflow_triggers || [];
    const triggered: string[] = [];

    for (const trigger of triggers) {
      if (!trigger.workflow?.is_active) continue;

      const triggerConfig = trigger.config as Record<string, unknown>;
      const watchedTable = triggerConfig?.table_name || 'watched_events';
      const watchedOp = triggerConfig?.operation || 'INSERT';

      if (watchedTable === tableName && watchedOp === operation) {
        try {
          // Create a run for this workflow
          await adminGraphQL(
            `mutation CreateDBEventRun($workflow_id: uuid!) {
              insert_workflow_runs_one(object: {
                workflow_id: $workflow_id,
                trigger_type: "db_event",
                status: "pending",
                started_at: "now()"
              }) { id }
            }`,
            { workflow_id: trigger.workflow_id }
          );
          triggered.push(trigger.workflow.name);
        } catch (err) {
          console.error(`Failed to trigger workflow ${trigger.workflow_id}:`, err);
        }
      }
    }

    return res.status(200).json({
      message: `Processed ${operation} on ${tableName}. Triggered ${triggered.length} workflow(s).`,
      triggered,
    });

  } catch (err: unknown) {
    console.error('dbEventTrigger error:', err);
    return res.status(500).json({
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
