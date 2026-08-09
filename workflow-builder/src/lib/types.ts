// ============================================================================
// TypeScript Types for AI Agent Workflow Builder
// ============================================================================

// --- Database Enums ---
export type OrgRole = 'owner' | 'editor' | 'viewer';

export type StepType =
  | 'llm_call'
  | 'http_request'
  | 'db_write'
  | 'notify'
  | 'conditional_branch'
  | 'approval_gate';

export type TriggerType = 'manual' | 'webhook' | 'scheduled' | 'db_event';

export type RunStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed';

export type StepRunStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'skipped';

// --- Database Models ---
export interface Organization {
  id: string;
  name: string;
  quota_limit: number;
  quota_used: number;
  quota_period_month: number;
  quota_period_year: number;
  created_at: string;
  updated_at: string;
  members?: OrgMember[];
  workflows?: Workflow[];
  usage_stats?: OrgUsageStats;
}

export interface OrgMember {
  id: string;
  org_id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
  org?: Organization;
}

export interface Workflow {
  id: string;
  org_id: string;
  name: string;
  description: string;
  is_active: boolean;
  created_by?: string;
  created_at: string;
  updated_at: string;
  org?: Organization;
  steps?: WorkflowStep[];
  triggers?: WorkflowTrigger[];
  runs?: WorkflowRun[];
}

export interface WorkflowStep {
  id: string;
  workflow_id: string;
  step_order: number;
  step_type: StepType;
  config: StepConfig;
  created_at: string;
  updated_at: string;
  workflow?: Workflow;
}

// --- Step Config Types ---
export interface LLMCallConfig {
  model?: string;
  system_prompt?: string;
  user_prompt: string;
  temperature?: number;
  max_tokens?: number;
}

export interface HTTPRequestConfig {
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  body?: string;
}

export interface DBWriteConfig {
  table_name: string;
  columns: Record<string, string>; // column_name -> value expression
}

export interface NotifyConfig {
  channel: 'slack' | 'email' | 'webhook';
  target: string; // email address, slack channel, or webhook URL
  message_template: string;
}

export interface ConditionalBranchConfig {
  condition: string; // JS expression to evaluate against prev step output
  true_label?: string;
  false_label?: string;
}

export interface ApprovalGateConfig {
  required_role: 'owner' | 'editor';
  message?: string;
  timeout_hours?: number;
}

export type StepConfig =
  | LLMCallConfig
  | HTTPRequestConfig
  | DBWriteConfig
  | NotifyConfig
  | ConditionalBranchConfig
  | ApprovalGateConfig
  | Record<string, unknown>;

export interface WorkflowTrigger {
  id: string;
  workflow_id: string;
  trigger_type: TriggerType;
  config: TriggerConfig;
  is_active: boolean;
  created_at: string;
  workflow?: Workflow;
}

export interface ManualTriggerConfig {
  label?: string;
}

export interface WebhookTriggerConfig {
  secret?: string;
  description?: string;
}

export interface ScheduledTriggerConfig {
  cron_expression: string;
  timezone?: string;
}

export interface DBEventTriggerConfig {
  table_name: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
}

export type TriggerConfig =
  | ManualTriggerConfig
  | WebhookTriggerConfig
  | ScheduledTriggerConfig
  | DBEventTriggerConfig
  | Record<string, unknown>;

export interface WorkflowRun {
  id: string;
  workflow_id: string;
  triggered_by?: string;
  trigger_type: string;
  status: RunStatus;
  started_at?: string;
  completed_at?: string;
  created_at: string;
  workflow?: Workflow;
  step_runs?: StepRun[];
}

export interface StepRun {
  id: string;
  workflow_run_id: string;
  workflow_step_id: string;
  step_order: number;
  status: StepRunStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  error?: string;
  attempt_count: number;
  approved_by?: string;
  approved_at?: string;
  started_at?: string;
  completed_at?: string;
  step?: WorkflowStep;
  run?: WorkflowRun;
}

export interface OrgUsageStats {
  org_id: string;
  org_name: string;
  quota_limit: number;
  quota_used: number;
  quota_remaining: number;
  avg_run_duration_seconds: number;
  total_runs_this_month: number;
  successful_runs_this_month: number;
  failed_runs_this_month: number;
}

// --- UI Types ---
export interface StepTypeInfo {
  type: StepType;
  label: string;
  description: string;
  icon: string;
  color: string;
  ownerOnly: boolean;
}

export interface TriggerTypeInfo {
  type: TriggerType;
  label: string;
  description: string;
  icon: string;
  ownerOnly: boolean;
}

// --- Action Types ---
export interface TriggerWorkflowRunOutput {
  workflow_run_id: string;
  status: string;
  message: string;
}

export interface ApproveStepOutput {
  success: boolean;
  message: string;
  workflow_run_id: string;
}

// --- Auth Context ---
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface OrgContext {
  org: Organization;
  membership: OrgMember;
  role: OrgRole;
}
