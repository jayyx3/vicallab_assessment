'use client';

import { useEffect, useState } from 'react';
import { useOrg } from '@/lib/org-context';
import nhost from '@/lib/nhost';
import { GET_ORG_WORKFLOWS } from '@/lib/graphql/queries';
import { canTriggerRun, canEditWorkflow, formatDate, STEP_TYPES, TRIGGER_TYPES } from '@/lib/utils';
import type { Workflow } from '@/lib/types';
import Link from 'next/link';
import {
  Workflow as WorkflowIcon, Plus, Play, ArrowRight,
  Clock, Zap, Activity, TrendingUp, CheckCircle2, XCircle,
} from 'lucide-react';

export default function DashboardPage() {
  const { currentOrg, loading: orgLoading } = useOrg();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentOrg) return;
    
    const fetchWorkflows = async () => {
      setLoading(true);
      try {
        const { data, error } = await nhost.graphql.request(GET_ORG_WORKFLOWS, {
          org_id: currentOrg.org.id,
        });
        if (data?.workflows) {
          setWorkflows(data.workflows);
        }
        if (error) console.error('Failed to load workflows:', error);
      } catch (err) {
        console.error('Error:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchWorkflows();
  }, [currentOrg]);

  if (orgLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div className="loader loader-lg" />
      </div>
    );
  }

  if (!currentOrg) {
    return (
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div className="page-header">
          <h1>Welcome to FlowForge</h1>
        </div>
        <div className="page-content">
          <div className="empty-state" style={{ minHeight: '50vh' }}>
            <WorkflowIcon size={64} style={{ opacity: 0.3, marginBottom: '1.5rem' }} />
            <h2 style={{ marginBottom: '0.75rem' }}>No Organization Found</h2>
            <p style={{ maxWidth: '400px', marginBottom: '1.5rem' }}>
              You need to be part of an organization to use FlowForge. 
              Create a new organization or ask an admin to invite you.
            </p>
            <Link href="/dashboard/org" className="btn btn-primary">
              <Plus size={18} />
              Create Organization
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const recentWorkflows = workflows.slice(0, 6);
  const totalRuns = workflows.reduce((acc, w) => acc + (w.runs?.length || 0), 0);

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.5rem' }}>Dashboard</h1>
          <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Welcome to {currentOrg.org.name}
          </p>
        </div>
        {canEditWorkflow(currentOrg.role) && (
          <Link href="/dashboard/workflows/new" className="btn btn-primary" id="btn-new-workflow">
            <Plus size={18} />
            New Workflow
          </Link>
        )}
      </div>

      <div className="page-content">
        {/* Stats Grid */}
        <div className="grid-4" style={{ marginBottom: '2rem' }}>
          <div className="card animate-slide-up" style={{ animationDelay: '0ms' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                background: 'var(--accent-violet-dim)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <WorkflowIcon size={20} color="var(--accent-violet)" />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{workflows.length}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Total Workflows</div>
              </div>
            </div>
          </div>

          <div className="card animate-slide-up" style={{ animationDelay: '50ms' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                background: 'var(--accent-blue-dim)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <Activity size={20} color="var(--accent-blue)" />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                  {workflows.filter(w => w.is_active).length}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Active</div>
              </div>
            </div>
          </div>

          <div className="card animate-slide-up" style={{ animationDelay: '100ms' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                background: 'var(--accent-emerald-dim)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <CheckCircle2 size={20} color="var(--accent-emerald)" />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                  {currentOrg.org.quota_used}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Runs Used</div>
              </div>
            </div>
          </div>

          <div className="card animate-slide-up" style={{ animationDelay: '150ms' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                background: 'var(--accent-amber-dim)', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <TrendingUp size={20} color="var(--accent-amber)" />
              </div>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                  {currentOrg.org.quota_limit - currentOrg.org.quota_used}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Runs Remaining</div>
              </div>
            </div>
          </div>
        </div>

        {/* Recent Workflows */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <h3>Recent Workflows</h3>
          <Link href="/dashboard/workflows" style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            View all <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
            <div className="loader" />
          </div>
        ) : recentWorkflows.length === 0 ? (
          <div className="empty-state card" style={{ minHeight: '200px' }}>
            <WorkflowIcon size={40} />
            <p style={{ marginTop: '0.75rem' }}>No workflows yet. Create your first one!</p>
          </div>
        ) : (
          <div className="grid-2">
            {recentWorkflows.map((workflow, i) => {
              const latestRun = workflow.runs?.[0];
              return (
                <Link
                  key={workflow.id}
                  href={`/dashboard/workflows/${workflow.id}`}
                  className="card animate-slide-up"
                  style={{
                    animationDelay: `${i * 50}ms`,
                    textDecoration: 'none',
                    color: 'inherit',
                    cursor: 'pointer',
                  }}
                  id={`workflow-card-${i}`}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                    <div>
                      <h4 style={{ marginBottom: '0.25rem' }}>{workflow.name}</h4>
                      <p style={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
                        {workflow.description || 'No description'}
                      </p>
                    </div>
                    {latestRun && (
                      <span className={`badge badge-${latestRun.status}`}>
                        {latestRun.status}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                    {workflow.steps?.slice(0, 4).map((step) => {
                      const info = STEP_TYPES[step.step_type];
                      return (
                        <span
                          key={step.id}
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.15rem 0.5rem',
                            borderRadius: 'var(--radius-full)',
                            background: info.color + '20',
                            color: info.color,
                          }}
                        >
                          {info.label}
                        </span>
                      );
                    })}
                    {(workflow.steps?.length || 0) > 4 && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        +{(workflow.steps?.length || 0) - 4} more
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <Zap size={12} />
                      {workflow.steps?.length || 0} steps
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <Clock size={12} />
                      {formatDate(workflow.updated_at)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
