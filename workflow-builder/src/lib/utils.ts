// ============================================================================
// Utility Functions & Constants
// ============================================================================

import type { StepType, TriggerType, StepTypeInfo, TriggerTypeInfo, RunStatus, StepRunStatus } from './types';

// --- Step Type Metadata ---
export const STEP_TYPES: Record<StepType, StepTypeInfo> = {
  llm_call: {
    type: 'llm_call',
    label: 'LLM Call',
    description: 'Call an AI language model to generate text',
    icon: 'Brain',
    color: '#8B5CF6', // violet
    ownerOnly: false,
  },
  http_request: {
    type: 'http_request',
    label: 'HTTP Request',
    description: 'Make a request to any external API',
    icon: 'Globe',
    color: '#3B82F6', // blue
    ownerOnly: false,
  },
  db_write: {
    type: 'db_write',
    label: 'Database Write',
    description: 'Save results to your database tables',
    icon: 'Database',
    color: '#10B981', // emerald
    ownerOnly: true,
  },
  notify: {
    type: 'notify',
    label: 'Notification',
    description: 'Send a Slack/email/webhook notification',
    icon: 'Bell',
    color: '#F59E0B', // amber
    ownerOnly: true,
  },
  conditional_branch: {
    type: 'conditional_branch',
    label: 'Conditional Branch',
    description: 'Route execution based on previous step output',
    icon: 'GitBranch',
    color: '#EC4899', // pink
    ownerOnly: false,
  },
  approval_gate: {
    type: 'approval_gate',
    label: 'Approval Gate',
    description: 'Pause execution until approved by authorized user',
    icon: 'ShieldCheck',
    color: '#F97316', // orange
    ownerOnly: false,
  },
};

// --- Trigger Type Metadata ---
export const TRIGGER_TYPES: Record<TriggerType, TriggerTypeInfo> = {
  manual: {
    type: 'manual',
    label: 'Manual',
    description: 'Start by clicking the Run button',
    icon: 'Play',
    ownerOnly: false,
  },
  webhook: {
    type: 'webhook',
    label: 'Webhook',
    description: 'Triggered by an external HTTP call',
    icon: 'Webhook',
    ownerOnly: true,
  },
  scheduled: {
    type: 'scheduled',
    label: 'Scheduled',
    description: 'Run on a cron schedule',
    icon: 'Clock',
    ownerOnly: false,
  },
  db_event: {
    type: 'db_event',
    label: 'Database Event',
    description: 'Triggered by a row change in a watched table',
    icon: 'Zap',
    ownerOnly: false,
  },
};

// --- Status Colors ---
export const STATUS_COLORS: Record<RunStatus | StepRunStatus, { bg: string; text: string; pulse?: boolean }> = {
  pending: { bg: 'rgba(100, 116, 139, 0.2)', text: '#94A3B8' },
  running: { bg: 'rgba(59, 130, 246, 0.2)', text: '#60A5FA', pulse: true },
  paused: { bg: 'rgba(245, 158, 11, 0.2)', text: '#FBBF24', pulse: true },
  completed: { bg: 'rgba(16, 185, 129, 0.2)', text: '#34D399' },
  failed: { bg: 'rgba(239, 68, 68, 0.2)', text: '#F87171' },
  skipped: { bg: 'rgba(100, 116, 139, 0.1)', text: '#64748B' },
};

// --- Default Step Configs ---
export const DEFAULT_STEP_CONFIGS: Record<StepType, Record<string, unknown>> = {
  llm_call: {
    model: 'llama3-8b-8192',
    system_prompt: 'You are a helpful assistant.',
    user_prompt: '',
    temperature: 0.7,
    max_tokens: 1024,
  },
  http_request: {
    url: '',
    method: 'GET',
    headers: {},
    body: '',
  },
  db_write: {
    table_name: 'watched_events',
    columns: {},
  },
  notify: {
    channel: 'webhook',
    target: '',
    message_template: '',
  },
  conditional_branch: {
    condition: '',
    true_label: 'True branch',
    false_label: 'False branch',
  },
  approval_gate: {
    required_role: 'editor',
    message: 'Please review and approve this step to continue.',
  },
};

// --- Helper Functions ---
export function getStepTypeInfo(type: StepType): StepTypeInfo {
  return STEP_TYPES[type];
}

export function getTriggerTypeInfo(type: TriggerType): TriggerTypeInfo {
  return TRIGGER_TYPES[type];
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(startStr?: string, endStr?: string): string {
  if (!startStr || !endStr) return '—';
  const start = new Date(startStr).getTime();
  const end = new Date(endStr).getTime();
  const diffMs = end - start;
  
  if (diffMs < 1000) return `${diffMs}ms`;
  if (diffMs < 60000) return `${(diffMs / 1000).toFixed(1)}s`;
  if (diffMs < 3600000) return `${Math.floor(diffMs / 60000)}m ${Math.floor((diffMs % 60000) / 1000)}s`;
  return `${Math.floor(diffMs / 3600000)}h ${Math.floor((diffMs % 3600000) / 60000)}m`;
}

export function getQuotaPercentage(used: number, limit: number): number {
  if (limit === 0) return 100;
  return Math.min(Math.round((used / limit) * 100), 100);
}

export function getQuotaColor(percentage: number): string {
  if (percentage >= 90) return '#EF4444';
  if (percentage >= 70) return '#F59E0B';
  return '#10B981';
}

export function canManageMembers(role: string): boolean {
  return role === 'owner';
}

export function canEditWorkflow(role: string): boolean {
  return role === 'owner' || role === 'editor';
}

export function canTriggerRun(role: string): boolean {
  return role === 'owner' || role === 'editor';
}

export function canApproveStep(role: string): boolean {
  return role === 'owner' || role === 'editor';
}

export function canAddRestrictedStep(role: string): boolean {
  return role === 'owner';
}
