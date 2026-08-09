'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useOrg } from '@/lib/org-context';
import nhost from '@/lib/nhost';
import { CREATE_WORKFLOW, INSERT_WORKFLOW_STEPS, INSERT_WORKFLOW_TRIGGERS } from '@/lib/graphql/mutations';
import {
  STEP_TYPES, TRIGGER_TYPES, DEFAULT_STEP_CONFIGS,
  canAddRestrictedStep, canEditWorkflow,
} from '@/lib/utils';
import type { StepType, TriggerType, WorkflowStep, WorkflowTrigger } from '@/lib/types';
import {
  Plus, ArrowLeft, Save, GripVertical, Trash2, ChevronDown, ChevronUp,
  Brain, Globe, Database, Bell, GitBranch, ShieldCheck,
  Play, Webhook, Clock, Zap, Lock, AlertTriangle,
} from 'lucide-react';
import Link from 'next/link';

const STEP_ICONS: Record<StepType, React.ReactNode> = {
  llm_call: <Brain size={18} />,
  http_request: <Globe size={18} />,
  db_write: <Database size={18} />,
  notify: <Bell size={18} />,
  conditional_branch: <GitBranch size={18} />,
  approval_gate: <ShieldCheck size={18} />,
};

interface DraftStep {
  tempId: string;
  step_type: StepType;
  config: Record<string, unknown>;
  expanded: boolean;
}

interface DraftTrigger {
  trigger_type: TriggerType;
  config: Record<string, unknown>;
  is_active: boolean;
}

export default function NewWorkflowPage() {
  const router = useRouter();
  const { currentOrg } = useOrg();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [triggers, setTriggers] = useState<DraftTrigger[]>([
    { trigger_type: 'manual', config: {}, is_active: true },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [addStepOpen, setAddStepOpen] = useState(false);

  const role = currentOrg?.role || 'viewer';

  const addStep = (type: StepType) => {
    setSteps([
      ...steps,
      {
        tempId: crypto.randomUUID(),
        step_type: type,
        config: { ...DEFAULT_STEP_CONFIGS[type] },
        expanded: true,
      },
    ]);
    setAddStepOpen(false);
  };

  const removeStep = (idx: number) => {
    setSteps(steps.filter((_, i) => i !== idx));
  };

  const moveStep = (idx: number, direction: 'up' | 'down') => {
    const newSteps = [...steps];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= newSteps.length) return;
    [newSteps[idx], newSteps[targetIdx]] = [newSteps[targetIdx], newSteps[idx]];
    setSteps(newSteps);
  };

  const updateStepConfig = (idx: number, key: string, value: unknown) => {
    const newSteps = [...steps];
    newSteps[idx] = {
      ...newSteps[idx],
      config: { ...newSteps[idx].config, [key]: value },
    };
    setSteps(newSteps);
  };

  const toggleStepExpanded = (idx: number) => {
    const newSteps = [...steps];
    newSteps[idx] = { ...newSteps[idx], expanded: !newSteps[idx].expanded };
    setSteps(newSteps);
  };

  const toggleTrigger = (type: TriggerType) => {
    const exists = triggers.find((t) => t.trigger_type === type);
    if (exists) {
      setTriggers(triggers.filter((t) => t.trigger_type !== type));
    } else {
      setTriggers([
        ...triggers,
        { trigger_type: type, config: getDefaultTriggerConfig(type), is_active: true },
      ]);
    }
  };

  const updateTriggerConfig = (type: TriggerType, key: string, value: unknown) => {
    setTriggers(
      triggers.map((t) =>
        t.trigger_type === type ? { ...t, config: { ...t.config, [key]: value } } : t
      )
    );
  };

  const getDefaultTriggerConfig = (type: TriggerType): Record<string, unknown> => {
    switch (type) {
      case 'scheduled': return { cron_expression: '0 * * * *', timezone: 'UTC' };
      case 'webhook': return { secret: '', description: '' };
      case 'db_event': return { table_name: 'watched_events', operation: 'INSERT' };
      default: return {};
    }
  };

  const handleSave = async () => {
    if (!currentOrg) return;
    if (!name.trim()) { setError('Workflow name is required'); return; }
    if (steps.length === 0) { setError('Add at least one step'); return; }

    setSaving(true);
    setError('');

    try {
      // Create workflow
      const { data: wfData, error: wfError } = await nhost.graphql.request(CREATE_WORKFLOW, {
        org_id: currentOrg.org.id,
        name: name.trim(),
        description: description.trim(),
      });

      if (wfError) {
        setError('Failed to create workflow');
        console.error(wfError);
        return;
      }

      const workflowId = wfData.insert_workflows_one.id;

      // Insert steps
      const stepObjects = steps.map((s, i) => ({
        workflow_id: workflowId,
        step_order: i + 1,
        step_type: s.step_type,
        config: s.config,
      }));

      await nhost.graphql.request(INSERT_WORKFLOW_STEPS, { objects: stepObjects });

      // Insert triggers
      if (triggers.length > 0) {
        const triggerObjects = triggers.map((t) => ({
          workflow_id: workflowId,
          trigger_type: t.trigger_type,
          config: t.config,
          is_active: t.is_active,
        }));
        await nhost.graphql.request(INSERT_WORKFLOW_TRIGGERS, { objects: triggerObjects });
      }

      router.push(`/dashboard/workflows/${workflowId}`);
    } catch (err) {
      setError('An error occurred while saving');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (!currentOrg || !canEditWorkflow(role)) {
    return (
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div className="page-content">
          <div className="empty-state" style={{ minHeight: '50vh' }}>
            <AlertTriangle size={48} color="var(--accent-amber)" />
            <h3 style={{ marginTop: '1rem' }}>Access Denied</h3>
            <p>You don&apos;t have permission to create workflows.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      {/* Header */}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/dashboard/workflows" className="btn btn-ghost">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 style={{ fontSize: '1.5rem' }}>Create Workflow</h1>
            <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
              Build your AI agent workflow step by step
            </p>
          </div>
        </div>
        <button
          className="btn btn-primary"
          onClick={handleSave}
          disabled={saving}
          id="btn-save-workflow"
        >
          {saving ? <span className="loader" style={{ width: '16px', height: '16px' }} /> : <Save size={18} />}
          Save Workflow
        </button>
      </div>

      <div className="page-content">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '1.5rem', alignItems: 'start' }}>
          {/* Main Builder Area */}
          <div>
            {/* Workflow Meta */}
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label className="label">Workflow Name</label>
                  <input
                    className="input"
                    placeholder="e.g., AI Content Pipeline"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    id="input-workflow-name"
                  />
                </div>
                <div>
                  <label className="label">Description</label>
                  <textarea
                    className="input textarea"
                    placeholder="What does this workflow do?"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    id="input-workflow-desc"
                  />
                </div>
              </div>
            </div>

            {/* Steps */}
            <div style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3>Steps ({steps.length})</h3>
            </div>

            {error && (
              <div style={{
                padding: '0.75rem 1rem',
                background: 'var(--accent-rose-dim)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--accent-rose)',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}>
                {error}
              </div>
            )}

            {/* Step List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
              {steps.map((step, idx) => {
                const info = STEP_TYPES[step.step_type];
                const isRestricted = info.ownerOnly && role !== 'owner';
                return (
                  <div key={step.tempId}>
                    <div className="step-card animate-slide-up" style={{
                      borderLeft: `3px solid ${info.color}`,
                      opacity: isRestricted ? 0.6 : 1,
                    }}>
                      {/* Step Header */}
                      <div className="step-card-header">
                        <div style={{ cursor: 'grab', color: 'var(--text-muted)' }}>
                          <GripVertical size={16} />
                        </div>
                        <div className="step-icon" style={{ background: info.color + '20' }}>
                          <span style={{ color: info.color }}>{STEP_ICONS[step.step_type]}</span>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontWeight: 500, fontSize: '0.9rem' }}>
                              Step {idx + 1}: {info.label}
                            </span>
                            {info.ownerOnly && (
                              <span className="owner-lock">
                                <Lock size={10} /> Owner only
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                            {info.description}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => moveStep(idx, 'up')} disabled={idx === 0}>
                            <ChevronUp size={14} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => moveStep(idx, 'down')} disabled={idx === steps.length - 1}>
                            <ChevronDown size={14} />
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => toggleStepExpanded(idx)}>
                            {step.expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => removeStep(idx)}>
                            <Trash2 size={14} color="var(--accent-rose)" />
                          </button>
                        </div>
                      </div>

                      {/* Step Config (Expanded) */}
                      {step.expanded && (
                        <div style={{
                          marginTop: '1rem',
                          paddingTop: '1rem',
                          borderTop: '1px solid var(--border-primary)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.75rem',
                        }}>
                          {renderStepConfig(step, idx, updateStepConfig)}
                        </div>
                      )}
                    </div>

                    {/* Connector */}
                    {idx < steps.length - 1 && <div className="step-connector" />}
                  </div>
                );
              })}
            </div>

            {/* Add Step Button */}
            <div style={{ marginTop: steps.length > 0 ? '0' : '0', position: 'relative' }}>
              {steps.length > 0 && <div className="step-connector" />}
              <button
                className="btn btn-secondary"
                onClick={() => setAddStepOpen(!addStepOpen)}
                style={{ width: '100%', padding: '0.875rem' }}
                id="btn-add-step"
              >
                <Plus size={18} />
                Add Step
              </button>

              {addStepOpen && (
                <div
                  className="animate-slide-down"
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    marginTop: '0.5rem',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-secondary)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '0.5rem',
                    zIndex: 20,
                    boxShadow: 'var(--shadow-lg)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '0.375rem',
                  }}
                >
                  {Object.values(STEP_TYPES).map((info) => {
                    const disabled = info.ownerOnly && !canAddRestrictedStep(role);
                    return (
                      <button
                        key={info.type}
                        onClick={() => !disabled && addStep(info.type)}
                        disabled={disabled}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          padding: '0.75rem',
                          background: 'transparent',
                          border: '1px solid var(--border-primary)',
                          borderRadius: 'var(--radius-md)',
                          cursor: disabled ? 'not-allowed' : 'pointer',
                          color: 'var(--text-primary)',
                          textAlign: 'left',
                          opacity: disabled ? 0.5 : 1,
                          transition: 'all var(--transition-fast)',
                        }}
                        onMouseEnter={(e) => {
                          if (!disabled) e.currentTarget.style.background = 'var(--bg-glass-hover)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <div className="step-icon" style={{ background: info.color + '20', width: '32px', height: '32px' }}>
                          <span style={{ color: info.color }}>{STEP_ICONS[info.type]}</span>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                            {info.label}
                            {info.ownerOnly && <Lock size={10} color="var(--accent-amber)" />}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>
                            {info.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar — Triggers */}
          <div>
            <div className="card" style={{ position: 'sticky', top: 'calc(var(--header-height) + 2rem)' }}>
              <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Triggers</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginBottom: '1rem' }}>
                How this workflow can be started
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {Object.values(TRIGGER_TYPES).map((info) => {
                  const isActive = triggers.some((t) => t.trigger_type === info.type);
                  const disabled = info.ownerOnly && role !== 'owner';
                  const trigger = triggers.find((t) => t.trigger_type === info.type);
                  const TriggerIcon = info.type === 'manual' ? Play
                    : info.type === 'webhook' ? Webhook
                    : info.type === 'scheduled' ? Clock
                    : Zap;

                  return (
                    <div key={info.type}>
                      <button
                        onClick={() => !disabled && toggleTrigger(info.type)}
                        disabled={disabled}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.625rem',
                          width: '100%',
                          padding: '0.625rem 0.75rem',
                          background: isActive ? 'var(--accent-violet-dim)' : 'var(--bg-glass)',
                          border: `1px solid ${isActive ? 'var(--accent-violet)' : 'var(--border-primary)'}`,
                          borderRadius: 'var(--radius-md)',
                          cursor: disabled ? 'not-allowed' : 'pointer',
                          color: isActive ? 'var(--accent-violet)' : 'var(--text-secondary)',
                          textAlign: 'left',
                          opacity: disabled ? 0.5 : 1,
                          transition: 'all var(--transition-fast)',
                          fontSize: '0.85rem',
                        }}
                      >
                        <TriggerIcon size={16} />
                        <span style={{ flex: 1, fontWeight: isActive ? 500 : 400 }}>{info.label}</span>
                        {info.ownerOnly && <Lock size={12} color="var(--accent-amber)" />}
                        {isActive && (
                          <div style={{
                            width: '8px', height: '8px',
                            borderRadius: '50%',
                            background: 'var(--accent-emerald)',
                          }} />
                        )}
                      </button>

                      {/* Trigger Config */}
                      {isActive && trigger && info.type === 'scheduled' && (
                        <div style={{ marginTop: '0.5rem', paddingLeft: '0.5rem' }}>
                          <label className="label">Cron Expression</label>
                          <input
                            className="input"
                            placeholder="0 * * * *"
                            value={(trigger.config.cron_expression as string) || ''}
                            onChange={(e) => updateTriggerConfig('scheduled', 'cron_expression', e.target.value)}
                            style={{ fontSize: '0.8rem' }}
                          />
                        </div>
                      )}

                      {isActive && trigger && info.type === 'db_event' && (
                        <div style={{ marginTop: '0.5rem', paddingLeft: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <div>
                            <label className="label">Watch Table</label>
                            <input
                              className="input"
                              placeholder="watched_events"
                              value={(trigger.config.table_name as string) || ''}
                              onChange={(e) => updateTriggerConfig('db_event', 'table_name', e.target.value)}
                              style={{ fontSize: '0.8rem' }}
                            />
                          </div>
                          <div>
                            <label className="label">Operation</label>
                            <select
                              className="input select"
                              value={(trigger.config.operation as string) || 'INSERT'}
                              onChange={(e) => updateTriggerConfig('db_event', 'operation', e.target.value)}
                              style={{ fontSize: '0.8rem' }}
                            >
                              <option value="INSERT">INSERT</option>
                              <option value="UPDATE">UPDATE</option>
                              <option value="DELETE">DELETE</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Step config renderer
function renderStepConfig(
  step: DraftStep,
  idx: number,
  update: (idx: number, key: string, value: unknown) => void
) {
  const config = step.config;

  switch (step.step_type) {
    case 'llm_call':
      return (
        <>
          <div>
            <label className="label">Model</label>
            <select
              className="input select"
              value={(config.model as string) || 'llama3-8b-8192'}
              onChange={(e) => update(idx, 'model', e.target.value)}
            >
              <option value="llama3-8b-8192">Llama 3 8B (Groq)</option>
              <option value="llama3-70b-8192">Llama 3 70B (Groq)</option>
              <option value="mixtral-8x7b-32768">Mixtral 8x7B (Groq)</option>
              <option value="gemma-7b-it">Gemma 7B (Groq)</option>
            </select>
          </div>
          <div>
            <label className="label">System Prompt</label>
            <textarea
              className="input textarea"
              placeholder="You are a helpful assistant..."
              value={(config.system_prompt as string) || ''}
              onChange={(e) => update(idx, 'system_prompt', e.target.value)}
              rows={2}
            />
          </div>
          <div>
            <label className="label">User Prompt</label>
            <textarea
              className="input textarea"
              placeholder="Analyze the following data: {{prev_output}}"
              value={(config.user_prompt as string) || ''}
              onChange={(e) => update(idx, 'user_prompt', e.target.value)}
              rows={3}
            />
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              Use {'{{prev_output}}'} to reference the previous step&apos;s output
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label className="label">Temperature</label>
              <input
                className="input"
                type="number"
                min="0" max="2" step="0.1"
                value={(config.temperature as number) ?? 0.7}
                onChange={(e) => update(idx, 'temperature', parseFloat(e.target.value))}
              />
            </div>
            <div>
              <label className="label">Max Tokens</label>
              <input
                className="input"
                type="number"
                min="1" max="8192"
                value={(config.max_tokens as number) ?? 1024}
                onChange={(e) => update(idx, 'max_tokens', parseInt(e.target.value))}
              />
            </div>
          </div>
        </>
      );

    case 'http_request':
      return (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '0.75rem' }}>
            <div>
              <label className="label">Method</label>
              <select
                className="input select"
                value={(config.method as string) || 'GET'}
                onChange={(e) => update(idx, 'method', e.target.value)}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="DELETE">DELETE</option>
                <option value="PATCH">PATCH</option>
              </select>
            </div>
            <div>
              <label className="label">URL</label>
              <input
                className="input"
                placeholder="https://api.example.com/data"
                value={(config.url as string) || ''}
                onChange={(e) => update(idx, 'url', e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label">Headers (JSON)</label>
            <textarea
              className="input textarea"
              placeholder='{"Authorization": "Bearer ..."}'
              value={typeof config.headers === 'object' ? JSON.stringify(config.headers, null, 2) : '{}'}
              onChange={(e) => {
                try { update(idx, 'headers', JSON.parse(e.target.value)); } catch { /* ignore parse errors while typing */ }
              }}
              rows={2}
            />
          </div>
          <div>
            <label className="label">Body</label>
            <textarea
              className="input textarea"
              placeholder='{"key": "value"}'
              value={(config.body as string) || ''}
              onChange={(e) => update(idx, 'body', e.target.value)}
              rows={3}
            />
          </div>
        </>
      );

    case 'db_write':
      return (
        <>
          <div>
            <label className="label">Target Table</label>
            <input
              className="input"
              placeholder="watched_events"
              value={(config.table_name as string) || ''}
              onChange={(e) => update(idx, 'table_name', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Column Mapping (JSON)</label>
            <textarea
              className="input textarea"
              placeholder='{"event_type": "workflow_result", "payload": "{{prev_output}}"}'
              value={typeof config.columns === 'object' ? JSON.stringify(config.columns, null, 2) : '{}'}
              onChange={(e) => {
                try { update(idx, 'columns', JSON.parse(e.target.value)); } catch { /* ignore */ }
              }}
              rows={3}
            />
          </div>
        </>
      );

    case 'notify':
      return (
        <>
          <div>
            <label className="label">Channel</label>
            <select
              className="input select"
              value={(config.channel as string) || 'webhook'}
              onChange={(e) => update(idx, 'channel', e.target.value)}
            >
              <option value="webhook">Webhook</option>
              <option value="email">Email</option>
              <option value="slack">Slack</option>
            </select>
          </div>
          <div>
            <label className="label">Target</label>
            <input
              className="input"
              placeholder="URL, email, or Slack channel"
              value={(config.target as string) || ''}
              onChange={(e) => update(idx, 'target', e.target.value)}
            />
          </div>
          <div>
            <label className="label">Message Template</label>
            <textarea
              className="input textarea"
              placeholder="Workflow completed with result: {{prev_output}}"
              value={(config.message_template as string) || ''}
              onChange={(e) => update(idx, 'message_template', e.target.value)}
              rows={2}
            />
          </div>
        </>
      );

    case 'conditional_branch':
      return (
        <>
          <div>
            <label className="label">Condition Expression</label>
            <input
              className="input"
              placeholder='output.sentiment === "positive"'
              value={(config.condition as string) || ''}
              onChange={(e) => update(idx, 'condition', e.target.value)}
            />
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              JS expression evaluated against previous step&apos;s output. Use `output` variable.
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label className="label">True Branch Label</label>
              <input
                className="input"
                placeholder="Continue"
                value={(config.true_label as string) || ''}
                onChange={(e) => update(idx, 'true_label', e.target.value)}
              />
            </div>
            <div>
              <label className="label">False Branch Label</label>
              <input
                className="input"
                placeholder="Skip remaining"
                value={(config.false_label as string) || ''}
                onChange={(e) => update(idx, 'false_label', e.target.value)}
              />
            </div>
          </div>
        </>
      );

    case 'approval_gate':
      return (
        <>
          <div>
            <label className="label">Required Role to Approve</label>
            <select
              className="input select"
              value={(config.required_role as string) || 'editor'}
              onChange={(e) => update(idx, 'required_role', e.target.value)}
            >
              <option value="editor">Editor or Owner</option>
              <option value="owner">Owner Only</option>
            </select>
          </div>
          <div>
            <label className="label">Approval Message</label>
            <textarea
              className="input textarea"
              placeholder="Please review and approve to continue..."
              value={(config.message as string) || ''}
              onChange={(e) => update(idx, 'message', e.target.value)}
              rows={2}
            />
          </div>
        </>
      );

    default:
      return <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No configuration needed</p>;
  }
}
