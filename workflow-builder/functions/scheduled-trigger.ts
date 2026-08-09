// ============================================================================
// scheduledTrigger — Hasura Cron Trigger Handler
// ============================================================================
// Called on a schedule by Hasura Cron Trigger. Checks all workflows with
// active scheduled triggers and fires matching ones.
// ============================================================================

import { Request, Response } from 'express';
import { adminGraphQL } from './_utils';

export default async function handler(req: Request, res: Response) {
  try {
    // Fetch all active scheduled triggers
    const data = await adminGraphQL(
      `query GetScheduledTriggers {
        workflow_triggers(where: {
          trigger_type: { _eq: "scheduled" },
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

      // Simple cron matching - for production use a proper cron parser
      // For the demo, we'll trigger workflows that have a scheduled trigger
      // configured to run at the current minute
      const cronExpr = (trigger.config as Record<string, unknown>)?.cron_expression as string;
      if (!cronExpr) continue;

      // Check if this should fire now (simplified)
      if (shouldFireCron(cronExpr)) {
        try {
          // Create a run for this workflow
          const runData = await adminGraphQL(
            `mutation CreateScheduledRun($workflow_id: uuid!) {
              insert_workflow_runs_one(object: {
                workflow_id: $workflow_id,
                trigger_type: "scheduled",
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
      message: `Checked ${triggers.length} scheduled triggers. Fired: ${triggered.length}`,
      triggered,
    });

  } catch (err: unknown) {
    console.error('scheduledTrigger error:', err);
    return res.status(500).json({
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}

function shouldFireCron(cronExpr: string): boolean {
  try {
    const parts = cronExpr.split(' ');
    if (parts.length !== 5) return false;

    const now = new Date();
    const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;

    return matchesCronField(minute, now.getMinutes()) &&
           matchesCronField(hour, now.getHours()) &&
           matchesCronField(dayOfMonth, now.getDate()) &&
           matchesCronField(month, now.getMonth() + 1) &&
           matchesCronField(dayOfWeek, now.getDay());
  } catch {
    return false;
  }
}

function matchesCronField(field: string, value: number): boolean {
  if (field === '*') return true;
  if (field.includes('/')) {
    const [, interval] = field.split('/');
    return value % parseInt(interval) === 0;
  }
  if (field.includes(',')) {
    return field.split(',').map(Number).includes(value);
  }
  if (field.includes('-')) {
    const [start, end] = field.split('-').map(Number);
    return value >= start && value <= end;
  }
  return parseInt(field) === value;
}
