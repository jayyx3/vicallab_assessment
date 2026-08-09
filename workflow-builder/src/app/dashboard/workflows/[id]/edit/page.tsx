'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useOrg } from '@/lib/org-context';
import nhost from '@/lib/nhost';
import { GET_WORKFLOW } from '@/lib/graphql/queries';
import {
  UPDATE_WORKFLOW, DELETE_WORKFLOW_STEPS, INSERT_WORKFLOW_STEPS,
  DELETE_WORKFLOW_TRIGGERS, INSERT_WORKFLOW_TRIGGERS,
} from '@/lib/graphql/mutations';
import {
  STEP_TYPES, TRIGGER_TYPES, DEFAULT_STEP_CONFIGS,
  canAddRestrictedStep, canEditWorkflow,
} from '@/lib/utils';
import type { StepType, TriggerType } from '@/lib/types';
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

export default function EditWorkflowPage() {
  const params = useParams();
  const router = useRouter();
  const { currentOrg } = useOrg();
  const workflowId = params.id as string;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [triggers, setTriggers] = useState<DraftTrigger[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addStepOpen, setAddStepOpen] = useState(false);

  const role = currentOrg?.role || 'viewer';

  useEffect(() => {
    const fetchWorkflow = async () => {
      try {
        const { data } = await nhost.graphql.request(GET_WORKFLOW, { id: workflowId });
        const wf = data?.workflows_by_pk;
        if (wf) {
          setName(wf.name);
          setDescription(wf.description || '');
          setIsActive(wf.is_active);
          setSteps(
            (wf.steps || []).map((s: { id: string; step_type: StepType; config: Record<string, unknown> }) => ({
              tempId: s.id,
              step_type: s.step_type,
              config: s.config || {},
              expanded: false,
            }))
          );
          setTriggers(
            (wf.triggers || []).map((t: { trigger_type: TriggerType; config: Record<string, unknown>; is_active: boolean }) => ({
              trigger_type: t.trigger_type,
              config: t.config || {},
              is_active: t.is_active,
            }))
          );
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchWorkflow();
  }, [workflowId]);

  const addStep = (type: StepType) => {
    setSteps([...steps, {
      tempId: crypto.randomUUID(),
      step_type: type,
      config: { ...DEFAULT_STEP_CONFIGS[type] },
      expanded: true,
    }]);
    setAddStepOpen(false);
  };

  const removeStep = (idx: number) => setSteps(steps.filter((_, i) => i !== idx));

  const moveStep = (idx: number, direction: 'up' | 'down') => {
    const newSteps = [...steps];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= newSteps.length) return;
    [newSteps[idx], newSteps[targetIdx]] = [newSteps[targetIdx], newSteps[idx]];
    setSteps(newSteps);
  };

  const updateStepConfig = (idx: number, key: string, value: unknown) => {
    const newSteps = [...steps];
    newSteps[idx] = { ...newSteps[idx], config: { ...newSteps[idx].config, [key]: value } };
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
      const defaultConfig: Record<string, unknown> = type === 'scheduled'
        ? { cron_expression: '0 * * * *' }
        : type === 'db_event'
        ? { table_name: 'watched_events', operation: 'INSERT' }
        : {};
      setTriggers([...triggers, { trigger_type: type, config: defaultConfig, is_active: true }]);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { setError('Workflow name is required'); return; }
    if (steps.length === 0) { setError('Add at least one step'); return; }
    setSaving(true);
    setError('');

    try {
      // Update workflow metadata
      await nhost.graphql.request(UPDATE_WORKFLOW, {
        id: workflowId,
        name: name.trim(),
        description: description.trim(),
        is_active: isActive,
      });

      // Replace steps (delete all, re-insert)
      await nhost.graphql.request(DELETE_WORKFLOW_STEPS, { workflow_id: workflowId });
      const stepObjects = steps.map((s, i) => ({
        workflow_id: workflowId,
        step_order: i + 1,
        step_type: s.step_type,
        config: s.config,
      }));
      await nhost.graphql.request(INSERT_WORKFLOW_STEPS, { objects: stepObjects });

      // Replace triggers
      await nhost.graphql.request(DELETE_WORKFLOW_TRIGGERS, { workflow_id: workflowId });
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
      setError('Failed to save workflow');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div className="loader loader-lg" />
      </div>
    );
  }

  if (!currentOrg || !canEditWorkflow(role)) {
    return (
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div className="page-content">
          <div className="empty-state" style={{ minHeight: '50vh' }}>
            <AlertTriangle size={48} color="var(--accent-amber)" />
            <h3 style={{ marginTop: '1rem' }}>Access Denied</h3>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href={`/dashboard/workflows/${workflowId}`} className="btn btn-ghost">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 style={{ fontSize: '1.5rem' }}>Edit Workflow</h1>
            <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>{name}</p>
          </div>
        </div>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving} id="btn-save-workflow">
          {saving ? <span className="loader" style={{ width: '16px', height: '16px' }} /> : <Save size={18} />}
          Save Changes
        </button>
      </div>

      <div className="page-content">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '1.5rem', alignItems: 'start' }}>
          <div>
            {/* Workflow Meta */}
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label className="label">Workflow Name</label>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="label">Description</label>
                  <textarea className="input textarea" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <label className="label" style={{ margin: 0 }}>Active</label>
                  <button
                    onClick={() => setIsActive(!isActive)}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      background: isActive ? 'var(--accent-emerald)' : 'var(--bg-tertiary)',
                      border: 'none', cursor: 'pointer', position: 'relative',
                      transition: 'background var(--transition-fast)',
                    }}
                  >
                    <div style={{
                      width: '18px', height: '18px', borderRadius: '50%',
                      background: 'white', position: 'absolute', top: '3px',
                      left: isActive ? '23px' : '3px',
                      transition: 'left var(--transition-fast)',
                    }} />
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div style={{ padding: '0.75rem', background: 'var(--accent-rose-dim)', borderRadius: 'var(--radius-md)', color: 'var(--accent-rose)', fontSize: '0.85rem', marginBottom: '1rem' }}>
                {error}
              </div>
            )}

            {/* Steps */}
            <h3 style={{ marginBottom: '1rem' }}>Steps ({steps.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
              {steps.map((step, idx) => {
                const info = STEP_TYPES[step.step_type];
                return (
                  <div key={step.tempId}>
                    <div className="step-card" style={{ borderLeft: `3px solid ${info.color}` }}>
                      <div className="step-card-header">
                        <div style={{ cursor: 'grab', color: 'var(--text-muted)' }}><GripVertical size={16} /></div>
                        <div className="step-icon" style={{ background: info.color + '20' }}>
                          <span style={{ color: info.color }}>{STEP_ICONS[step.step_type]}</span>
                        </div>
                        <div style={{ flex: 1 }}>
                          <span style={{ fontWeight: 500 }}>Step {idx + 1}: {info.label}</span>
                          {info.ownerOnly && <span className="owner-lock" style={{ marginLeft: '0.5rem' }}><Lock size={10} /> Owner</span>}
                        </div>
                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => moveStep(idx, 'up')} disabled={idx === 0}><ChevronUp size={14} /></button>
                          <button className="btn btn-ghost btn-sm" onClick={() => moveStep(idx, 'down')} disabled={idx === steps.length - 1}><ChevronDown size={14} /></button>
                          <button className="btn btn-ghost btn-sm" onClick={() => toggleStepExpanded(idx)}>
                            {step.expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => removeStep(idx)}>
                            <Trash2 size={14} color="var(--accent-rose)" />
                          </button>
                        </div>
                      </div>
                      {step.expanded && (
                        <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-primary)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                          {renderStepConfig(step, idx, updateStepConfig)}
                        </div>
                      )}
                    </div>
                    {idx < steps.length - 1 && <div className="step-connector" />}
                  </div>
                );
              })}
            </div>

            {/* Add Step */}
            <div style={{ marginTop: steps.length > 0 ? '0' : '0', position: 'relative' }}>
              {steps.length > 0 && <div className="step-connector" />}
              <button className="btn btn-secondary" onClick={() => setAddStepOpen(!addStepOpen)} style={{ width: '100%', padding: '0.875rem' }}>
                <Plus size={18} /> Add Step
              </button>
              {addStepOpen && (
                <div className="animate-slide-down" style={{
                  position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '0.5rem',
                  background: 'var(--bg-secondary)', border: '1px solid var(--border-secondary)',
                  borderRadius: 'var(--radius-lg)', padding: '0.5rem', zIndex: 20,
                  boxShadow: 'var(--shadow-lg)', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.375rem',
                }}>
                  {Object.values(STEP_TYPES).map((info) => {
                    const disabled = info.ownerOnly && !canAddRestrictedStep(role);
                    return (
                      <button key={info.type} onClick={() => !disabled && addStep(info.type)} disabled={disabled}
                        style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem', background: 'transparent', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-md)', cursor: disabled ? 'not-allowed' : 'pointer', color: 'var(--text-primary)', textAlign: 'left', opacity: disabled ? 0.5 : 1 }}
                      >
                        <div className="step-icon" style={{ background: info.color + '20', width: '32px', height: '32px' }}>
                          <span style={{ color: info.color }}>{STEP_ICONS[info.type]}</span>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 500 }}>{info.label}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>{info.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right — Triggers */}
          <div>
            <div className="card" style={{ position: 'sticky', top: 'calc(var(--header-height) + 2rem)' }}>
              <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>Triggers</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {Object.values(TRIGGER_TYPES).map((info) => {
                  const isActive = triggers.some((t) => t.trigger_type === info.type);
                  const disabled = info.ownerOnly && role !== 'owner';
                  const TriggerIcon = info.type === 'manual' ? Play : info.type === 'webhook' ? Webhook : info.type === 'scheduled' ? Clock : Zap;
                  return (
                    <button key={info.type} onClick={() => !disabled && toggleTrigger(info.type)} disabled={disabled}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '0.625rem', width: '100%', padding: '0.625rem 0.75rem',
                        background: isActive ? 'var(--accent-violet-dim)' : 'var(--bg-glass)',
                        border: `1px solid ${isActive ? 'var(--accent-violet)' : 'var(--border-primary)'}`,
                        borderRadius: 'var(--radius-md)', cursor: disabled ? 'not-allowed' : 'pointer',
                        color: isActive ? 'var(--accent-violet)' : 'var(--text-secondary)', textAlign: 'left', opacity: disabled ? 0.5 : 1,
                        fontSize: '0.85rem', transition: 'all var(--transition-fast)',
                      }}
                    >
                      <TriggerIcon size={16} />
                      <span style={{ flex: 1 }}>{info.label}</span>
                      {info.ownerOnly && <Lock size={12} color="var(--accent-amber)" />}
                      {isActive && <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent-emerald)' }} />}
                    </button>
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

function renderStepConfig(
  step: DraftStep,
  idx: number,
  update: (idx: number, key: string, value: unknown) => void
) {
  const c = step.config;
  switch (step.step_type) {
    case 'llm_call':
      return (<>
        <div><label className="label">Model</label><select className="input select" value={(c.model as string) || 'llama3-8b-8192'} onChange={(e) => update(idx, 'model', e.target.value)}><option value="llama3-8b-8192">Llama 3 8B</option><option value="llama3-70b-8192">Llama 3 70B</option><option value="mixtral-8x7b-32768">Mixtral 8x7B</option></select></div>
        <div><label className="label">System Prompt</label><textarea className="input textarea" value={(c.system_prompt as string) || ''} onChange={(e) => update(idx, 'system_prompt', e.target.value)} rows={2} /></div>
        <div><label className="label">User Prompt</label><textarea className="input textarea" value={(c.user_prompt as string) || ''} onChange={(e) => update(idx, 'user_prompt', e.target.value)} rows={3} /></div>
      </>);
    case 'http_request':
      return (<>
        <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '0.75rem' }}>
          <div><label className="label">Method</label><select className="input select" value={(c.method as string) || 'GET'} onChange={(e) => update(idx, 'method', e.target.value)}><option value="GET">GET</option><option value="POST">POST</option><option value="PUT">PUT</option><option value="DELETE">DELETE</option></select></div>
          <div><label className="label">URL</label><input className="input" value={(c.url as string) || ''} onChange={(e) => update(idx, 'url', e.target.value)} /></div>
        </div>
        <div><label className="label">Body</label><textarea className="input textarea" value={(c.body as string) || ''} onChange={(e) => update(idx, 'body', e.target.value)} rows={3} /></div>
      </>);
    case 'conditional_branch':
      return (<>
        <div><label className="label">Condition</label><input className="input" value={(c.condition as string) || ''} onChange={(e) => update(idx, 'condition', e.target.value)} placeholder='output.sentiment === "positive"' /></div>
      </>);
    case 'approval_gate':
      return (<>
        <div><label className="label">Required Role</label><select className="input select" value={(c.required_role as string) || 'editor'} onChange={(e) => update(idx, 'required_role', e.target.value)}><option value="editor">Editor or Owner</option><option value="owner">Owner Only</option></select></div>
        <div><label className="label">Message</label><textarea className="input textarea" value={(c.message as string) || ''} onChange={(e) => update(idx, 'message', e.target.value)} rows={2} /></div>
      </>);
    case 'db_write':
      return (<>
        <div><label className="label">Table</label><input className="input" value={(c.table_name as string) || ''} onChange={(e) => update(idx, 'table_name', e.target.value)} /></div>
      </>);
    case 'notify':
      return (<>
        <div><label className="label">Channel</label><select className="input select" value={(c.channel as string) || 'webhook'} onChange={(e) => update(idx, 'channel', e.target.value)}><option value="webhook">Webhook</option><option value="email">Email</option></select></div>
        <div><label className="label">Target</label><input className="input" value={(c.target as string) || ''} onChange={(e) => update(idx, 'target', e.target.value)} /></div>
      </>);
    default: return null;
  }
}
