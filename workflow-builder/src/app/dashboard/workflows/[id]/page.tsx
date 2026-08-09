'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useOrg } from '@/lib/org-context';
import nhost from '@/lib/nhost';
import { GET_WORKFLOW } from '@/lib/graphql/queries';
import { TRIGGER_WORKFLOW_RUN, APPROVE_STEP } from '@/lib/graphql/mutations';
import {
  STEP_TYPES, TRIGGER_TYPES, formatDate, formatDuration,
  canTriggerRun, canApproveStep, canEditWorkflow,
} from '@/lib/utils';
import type { Workflow, WorkflowRun, StepRun, RunStatus, StepRunStatus } from '@/lib/types';
import Link from 'next/link';
import {
  ArrowLeft, Play, Edit, RefreshCw, CheckCircle2, XCircle,
  Clock, Pause, AlertCircle, SkipForward, Loader,
  Brain, Globe, Database, Bell, GitBranch, ShieldCheck,
  ChevronDown, ChevronUp, ExternalLink,
} from 'lucide-react';

const STATUS_ICONS: Record<string, React.ReactNode> = {
  pending: <Clock size={16} />,
  running: <Loader size={16} className="animate-spin" />,
  paused: <Pause size={16} />,
  completed: <CheckCircle2 size={16} />,
  failed: <XCircle size={16} />,
  skipped: <SkipForward size={16} />,
};

import { useUserData } from '@nhost/react';
import { runWorkflowDirectly, approveStepDirectly } from '@/lib/workflow-runner';

const STEP_ICONS: Record<string, React.ReactNode> = {
  llm_call: <Brain size={16} />,
  http_request: <Globe size={16} />,
  db_write: <Database size={16} />,
  notify: <Bell size={16} />,
  conditional_branch: <GitBranch size={16} />,
  approval_gate: <ShieldCheck size={16} />,
};

export default function WorkflowDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { currentOrg } = useOrg();
  const user = useUserData();
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [selectedRun, setSelectedRun] = useState<WorkflowRun | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  const [approving, setApproving] = useState<string | null>(null);
  const [pollInterval, setPollInterval] = useState<NodeJS.Timeout | null>(null);

  const workflowId = params.id as string;
  const role = currentOrg?.role || 'viewer';

  const fetchWorkflow = useCallback(async () => {
    try {
      const { data, error } = await nhost.graphql.request(GET_WORKFLOW, { id: workflowId });
      if (data?.workflows_by_pk) {
        setWorkflow(data.workflows_by_pk);
        // Auto-select latest run
        if (data.workflows_by_pk.runs?.length > 0) {
          setSelectedRun(data.workflows_by_pk.runs[0]);
        }
      }
      if (error) console.error(error);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [workflowId]);

  useEffect(() => {
    fetchWorkflow();
  }, [fetchWorkflow]);

  // Poll for updates when a run is active
  useEffect(() => {
    if (selectedRun && (selectedRun.status === 'running' || selectedRun.status === 'paused')) {
      const interval = setInterval(() => {
        fetchWorkflow();
      }, 1500); // Poll every 1.5 seconds for live updates
      setPollInterval(interval);
      return () => clearInterval(interval);
    } else if (pollInterval) {
      clearInterval(pollInterval);
      setPollInterval(null);
    }
  }, [selectedRun?.status]);

  const handleTriggerRun = async () => {
    if (!workflow || !user) return;
    setRunning(true);
    try {
      // 1. Try Hasura Action
      const { data, error } = await nhost.graphql.request(TRIGGER_WORKFLOW_RUN, {
        workflow_id: workflowId,
      });

      if (error) {
        console.warn('Action trigger unavailable, using direct runner:', error);
        // 2. Direct runner fallback
        await runWorkflowDirectly(workflow, user.id);
      }
      await fetchWorkflow();
    } catch (err) {
      console.warn('Action trigger catch, using direct runner fallback:', err);
      try {
        await runWorkflowDirectly(workflow, user.id);
        await fetchWorkflow();
      } catch (fallbackErr: unknown) {
        console.error('Direct run failed:', fallbackErr);
        alert(`Failed to run workflow: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)}`);
      }
    } finally {
      setRunning(false);
    }
  };

  const handleApproveStep = async (stepRunId: string) => {
    if (!user) return;
    setApproving(stepRunId);
    try {
      const { data, error } = await nhost.graphql.request(APPROVE_STEP, {
        step_run_id: stepRunId,
      });
      if (error) {
        console.warn('Action approve unavailable, using direct approve:', error);
        await approveStepDirectly(stepRunId, user.id, workflowId);
      }
      await fetchWorkflow();
    } catch (err) {
      console.warn('Action approve catch, using direct approve fallback:', err);
      try {
        await approveStepDirectly(stepRunId, user.id, workflowId);
        await fetchWorkflow();
      } catch (fallbackErr) {
        console.error('Direct approve failed:', fallbackErr);
      }
    } finally {
      setApproving(null);
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div className="loader loader-lg" />
      </div>
    );
  }

  if (!workflow) {
    return (
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div className="page-content">
          <div className="empty-state" style={{ minHeight: '50vh' }}>
            <AlertCircle size={48} color="var(--accent-rose)" />
            <h3 style={{ marginTop: '1rem' }}>Workflow Not Found</h3>
            <p>This workflow doesn&apos;t exist or you don&apos;t have access.</p>
            <Link href="/dashboard/workflows" className="btn btn-secondary" style={{ marginTop: '1rem' }}>
              <ArrowLeft size={16} /> Back to Workflows
            </Link>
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h1 style={{ fontSize: '1.5rem' }}>{workflow.name}</h1>
              {!workflow.is_active && (
                <span className="badge badge-pending">Disabled</span>
              )}
            </div>
            <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
              {workflow.description || 'No description'} · {workflow.steps?.length || 0} steps
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {canEditWorkflow(role) && (
            <Link href={`/dashboard/workflows/${workflow.id}/edit`} className="btn btn-secondary">
              <Edit size={16} /> Edit
            </Link>
          )}
          {canTriggerRun(role) && (
            <button
              className="btn btn-primary"
              onClick={handleTriggerRun}
              disabled={running}
              id="btn-run-workflow"
            >
              {running ? (
                <span className="loader" style={{ width: '16px', height: '16px' }} />
              ) : (
                <Play size={16} />
              )}
              Run Workflow
            </button>
          )}
        </div>
      </div>

      <div className="page-content">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: '1.5rem', alignItems: 'start' }}>
          {/* Left — Workflow Steps & Info */}
          <div>
            {/* Steps Overview */}
            <h3 style={{ marginBottom: '1rem' }}>Workflow Steps</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
              {workflow.steps?.map((step, idx) => {
                const info = STEP_TYPES[step.step_type];
                const stepRun = selectedRun?.step_runs?.find(
                  (sr) => sr.workflow_step_id === step.id || sr.step_order === step.step_order
                );
                const isPaused = (stepRun?.status === 'paused') || (selectedRun?.status === 'paused' && step.step_type === 'approval_gate');
                const status = isPaused ? 'paused' : (stepRun?.status || 'pending');

                return (
                  <div key={step.id}>
                    <div
                      className="step-card"
                      style={{
                        borderLeft: `3px solid ${info.color}`,
                        cursor: 'pointer',
                      }}
                      onClick={() => stepRun && toggleExpanded(step.id)}
                    >
                      <div className="step-card-header">
                        <div className="step-icon" style={{ background: info.color + '20' }}>
                          <span style={{ color: info.color }}>{STEP_ICONS[step.step_type]}</span>
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 500, fontSize: '0.9rem' }}>
                            Step {step.step_order}: {info.label}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                            {info.description}
                          </div>
                        </div>

                        {/* Step Status Badge */}
                        <span className={`badge badge-${status}`}>
                          {STATUS_ICONS[status]}
                          {status}
                          {stepRun?.attempt_count && stepRun.attempt_count > 1 && (
                            <span style={{ marginLeft: '0.25rem' }}>
                              ({stepRun.attempt_count} attempts)
                            </span>
                          )}
                        </span>

                        {/* Approve Button for paused approval_gate */}
                        {isPaused && canApproveStep(role) && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              const targetStepRunId = stepRun?.id || selectedRun?.step_runs?.find(sr => sr.step_order === step.step_order || sr.workflow_step_id === step.id)?.id;
                              if (targetStepRunId) handleApproveStep(targetStepRunId);
                            }}
                            disabled={Boolean(approving)}
                            id="btn-approve-step"
                            style={{
                              background: 'var(--accent-emerald)',
                              borderColor: 'var(--accent-emerald)',
                              color: 'white',
                              fontWeight: 600,
                              marginLeft: '0.5rem',
                            }}
                          >
                            {approving ? (
                              <span className="loader" style={{ width: '14px', height: '14px' }} />
                            ) : (
                              <CheckCircle2 size={14} />
                            )}
                            Approve Step
                          </button>
                        )}
                      </div>

                      {/* Expanded Step Details */}
                      {expandedSteps.has(step.id) && stepRun && (
                        <div style={{
                          marginTop: '0.75rem',
                          paddingTop: '0.75rem',
                          borderTop: '1px solid var(--border-primary)',
                        }}>
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: '0.5rem',
                            marginBottom: '0.75rem',
                            fontSize: '0.8rem',
                          }}>
                            <div>
                              <span style={{ color: 'var(--text-muted)' }}>Started: </span>
                              {stepRun.started_at ? formatDate(stepRun.started_at) : '—'}
                            </div>
                            <div>
                              <span style={{ color: 'var(--text-muted)' }}>Duration: </span>
                              {formatDuration(stepRun.started_at || undefined, stepRun.completed_at || undefined)}
                            </div>
                            {stepRun.approved_by && (
                              <>
                                <div>
                                  <span style={{ color: 'var(--text-muted)' }}>Approved by: </span>
                                  {stepRun.approved_by}
                                </div>
                                <div>
                                  <span style={{ color: 'var(--text-muted)' }}>Approved at: </span>
                                  {stepRun.approved_at ? formatDate(stepRun.approved_at) : '—'}
                                </div>
                              </>
                            )}
                          </div>

                          {stepRun.error && (
                            <div style={{
                              padding: '0.5rem 0.75rem',
                              background: 'var(--accent-rose-dim)',
                              borderRadius: 'var(--radius-sm)',
                              color: 'var(--accent-rose)',
                              fontSize: '0.8rem',
                              marginBottom: '0.5rem',
                            }}>
                              Error: {stepRun.error}
                            </div>
                          )}

                          {stepRun.input && Object.keys(stepRun.input).length > 0 && (
                            <div style={{ marginBottom: '0.5rem' }}>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.25rem', fontWeight: 500 }}>
                                Input
                              </div>
                              <div className="code-block">
                                {JSON.stringify(stepRun.input, null, 2)}
                              </div>
                            </div>
                          )}

                          {stepRun.output && Object.keys(stepRun.output).length > 0 && (
                            <div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.25rem', fontWeight: 500 }}>
                                Output
                              </div>
                              <div className="code-block">
                                {JSON.stringify(stepRun.output, null, 2)}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Connector */}
                    {idx < (workflow.steps?.length || 0) - 1 && (
                      <div className="step-connector" />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Triggers */}
            <h3 style={{ marginTop: '2rem', marginBottom: '1rem' }}>Triggers</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {workflow.triggers?.map((trigger) => {
                const info = TRIGGER_TYPES[trigger.trigger_type];
                return (
                  <div key={trigger.id} className="card" style={{ padding: '0.75rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ color: 'var(--accent-violet)' }}>
                        {info.type === 'manual' ? <Play size={14} /> :
                         info.type === 'webhook' ? <ExternalLink size={14} /> :
                         info.type === 'scheduled' ? <Clock size={14} /> :
                         <Database size={14} />}
                      </span>
                      <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>{info.label}</span>
                      {trigger.is_active ? (
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-emerald)' }} />
                      ) : (
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Inactive</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right — Run History */}
          <div>
            <div className="card" style={{ position: 'sticky', top: 'calc(var(--header-height) + 2rem)' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '1rem',
              }}>
                <h3 style={{ fontSize: '1rem' }}>Run History</h3>
                <button className="btn btn-ghost btn-sm" onClick={fetchWorkflow}>
                  <RefreshCw size={14} />
                </button>
              </div>

              {(!workflow.runs || workflow.runs.length === 0) ? (
                <div className="empty-state" style={{ padding: '1.5rem' }}>
                  <Play size={32} />
                  <p style={{ marginTop: '0.75rem', fontSize: '0.85rem' }}>
                    No runs yet. Click &quot;Run Workflow&quot; to start.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {workflow.runs.map((run) => (
                    <button
                      key={run.id}
                      onClick={() => setSelectedRun(run)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.75rem',
                        background: selectedRun?.id === run.id ? 'var(--accent-violet-dim)' : 'var(--bg-glass)',
                        border: `1px solid ${selectedRun?.id === run.id ? 'var(--accent-violet)' : 'var(--border-primary)'}`,
                        borderRadius: 'var(--radius-md)',
                        cursor: 'pointer',
                        width: '100%',
                        textAlign: 'left',
                        color: 'var(--text-primary)',
                        fontSize: '0.85rem',
                        transition: 'all var(--transition-fast)',
                      }}
                    >
                      <span className={`badge badge-${run.status}`} style={{ padding: '0.2rem 0.4rem' }}>
                        {STATUS_ICONS[run.status]}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 500, fontSize: '0.8rem' }}>
                          {run.trigger_type} trigger
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {formatDate(run.created_at)}
                        </div>
                      </div>
                      <span className={`badge badge-${run.status}`} style={{ fontSize: '0.65rem' }}>
                        {run.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Live Status Indicator */}
              {selectedRun && (selectedRun.status === 'running' || selectedRun.status === 'paused') && (
                <div style={{
                  marginTop: '1rem',
                  padding: '0.75rem',
                  background: selectedRun.status === 'running' ? 'var(--accent-blue-dim)' : 'var(--accent-amber-dim)',
                  borderRadius: 'var(--radius-md)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  fontSize: '0.8rem',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div className="loader" style={{
                      width: '14px', height: '14px', borderWidth: '2px',
                      borderTopColor: selectedRun.status === 'running' ? 'var(--accent-blue)' : 'var(--accent-amber)',
                    }} />
                    <span style={{
                      color: selectedRun.status === 'running' ? 'var(--accent-blue)' : 'var(--accent-amber)',
                      fontWeight: 500,
                    }}>
                      {selectedRun.status === 'running' ? 'Executing steps...' : 'Waiting for approval...'}
                    </span>
                  </div>

                  {selectedRun.status === 'paused' && canApproveStep(role) && (
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        const targetStepRunId = selectedRun.step_runs?.find(sr => sr.status === 'paused' || sr.step?.step_type === 'approval_gate')?.id;
                        if (targetStepRunId) handleApproveStep(targetStepRunId);
                      }}
                      disabled={Boolean(approving)}
                      id="btn-approve-panel"
                      style={{
                        width: '100%',
                        marginTop: '0.5rem',
                        background: 'var(--accent-emerald)',
                        borderColor: 'var(--accent-emerald)',
                        color: 'white',
                        fontWeight: 600,
                        gap: '0.5rem',
                      }}
                    >
                      {approving ? (
                        <span className="loader" style={{ width: '16px', height: '16px' }} />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}
                      Approve & Resume
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
