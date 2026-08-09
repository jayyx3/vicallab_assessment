'use client';

import { useEffect, useState } from 'react';
import { useOrg } from '@/lib/org-context';
import nhost from '@/lib/nhost';
import { GET_ORG_WORKFLOWS } from '@/lib/graphql/queries';
import { DELETE_WORKFLOW } from '@/lib/graphql/mutations';
import { canEditWorkflow, canTriggerRun, formatDate, STEP_TYPES } from '@/lib/utils';
import type { Workflow } from '@/lib/types';
import Link from 'next/link';
import {
  Plus, Search, Filter, Workflow as WorkflowIcon,
  Clock, Zap, MoreVertical, Trash2, Edit, Play,
} from 'lucide-react';

export default function WorkflowsPage() {
  const { currentOrg } = useOrg();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState<string | null>(null);

  const fetchWorkflows = async () => {
    if (!currentOrg) return;
    setLoading(true);
    try {
      const { data } = await nhost.graphql.request(GET_ORG_WORKFLOWS, {
        org_id: currentOrg.org.id,
      });
      if (data?.workflows) setWorkflows(data.workflows);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflows();
  }, [currentOrg]);

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this workflow?')) return;
    try {
      await nhost.graphql.request(DELETE_WORKFLOW, { id });
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      console.error(err);
    }
    setMenuOpen(null);
  };

  const filtered = workflows.filter((w) =>
    w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    w.description?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.5rem' }}>Workflows</h1>
          <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
            {workflows.length} workflow{workflows.length !== 1 ? 's' : ''} in {currentOrg?.org.name}
          </p>
        </div>
        {currentOrg && canEditWorkflow(currentOrg.role) && (
          <Link href="/dashboard/workflows/new" className="btn btn-primary" id="btn-create-workflow">
            <Plus size={18} />
            New Workflow
          </Link>
        )}
      </div>

      <div className="page-content">
        {/* Search */}
        <div style={{ marginBottom: '1.5rem', position: 'relative' }}>
          <Search size={16} style={{
            position: 'absolute',
            left: '0.875rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
          }} />
          <input
            className="input"
            placeholder="Search workflows..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.5rem', maxWidth: '400px' }}
            id="input-search-workflows"
          />
        </div>

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
            <div className="loader loader-lg" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state card" style={{ minHeight: '300px' }}>
            <WorkflowIcon size={48} />
            <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem' }}>
              {searchQuery ? 'No matching workflows' : 'No workflows yet'}
            </h3>
            <p style={{ marginBottom: '1.5rem' }}>
              {searchQuery
                ? 'Try a different search term'
                : 'Create your first workflow to get started'
              }
            </p>
            {!searchQuery && canEditWorkflow(currentOrg?.role || '') && (
              <Link href="/dashboard/workflows/new" className="btn btn-primary">
                <Plus size={18} />
                Create Workflow
              </Link>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {filtered.map((workflow, i) => {
              const latestRun = workflow.runs?.[0];
              return (
                <div
                  key={workflow.id}
                  className="card animate-slide-up"
                  style={{
                    animationDelay: `${i * 30}ms`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1rem',
                    padding: '1.25rem',
                  }}
                  id={`workflow-item-${i}`}
                >
                  {/* Icon */}
                  <div style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--gradient-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <WorkflowIcon size={22} color="white" />
                  </div>

                  {/* Info */}
                  <Link
                    href={`/dashboard/workflows/${workflow.id}`}
                    style={{ flex: 1, textDecoration: 'none', color: 'inherit', minWidth: 0 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                      <h4 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {workflow.name}
                      </h4>
                      {!workflow.is_active && (
                        <span className="badge" style={{
                          background: 'rgba(100, 116, 139, 0.15)',
                          color: 'var(--text-muted)',
                          fontSize: '0.65rem',
                        }}>
                          Disabled
                        </span>
                      )}
                    </div>
                    <p style={{
                      fontSize: '0.8rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginBottom: '0.375rem',
                    }}>
                      {workflow.description || 'No description'}
                    </p>
                    <div style={{
                      display: 'flex',
                      gap: '0.75rem',
                      fontSize: '0.75rem',
                      color: 'var(--text-muted)',
                    }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Zap size={12} />
                        {workflow.steps?.length || 0} steps
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Clock size={12} />
                        Updated {formatDate(workflow.updated_at)}
                      </span>
                    </div>
                  </Link>

                  {/* Step type badges */}
                  <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap', maxWidth: '250px' }}>
                    {workflow.steps?.slice(0, 3).map((step) => {
                      const info = STEP_TYPES[step.step_type];
                      return (
                        <span
                          key={step.id}
                          style={{
                            fontSize: '0.65rem',
                            padding: '0.125rem 0.4rem',
                            borderRadius: 'var(--radius-full)',
                            background: info.color + '20',
                            color: info.color,
                          }}
                        >
                          {info.label}
                        </span>
                      );
                    })}
                  </div>

                  {/* Status */}
                  {latestRun && (
                    <span className={`badge badge-${latestRun.status}`} style={{ flexShrink: 0 }}>
                      {latestRun.status}
                    </span>
                  )}

                  {/* Actions */}
                  {currentOrg && canEditWorkflow(currentOrg.role) && (
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <button
                        className="btn btn-ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpen(menuOpen === workflow.id ? null : workflow.id);
                        }}
                      >
                        <MoreVertical size={16} />
                      </button>
                      {menuOpen === workflow.id && (
                        <div
                          className="animate-slide-down"
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: '100%',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-secondary)',
                            borderRadius: 'var(--radius-md)',
                            padding: '0.25rem',
                            zIndex: 10,
                            minWidth: '140px',
                            boxShadow: 'var(--shadow-lg)',
                          }}
                        >
                          <Link
                            href={`/dashboard/workflows/${workflow.id}/edit`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.5rem 0.75rem',
                              fontSize: '0.85rem',
                              color: 'var(--text-primary)',
                              borderRadius: 'var(--radius-sm)',
                              textDecoration: 'none',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--bg-glass-hover)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                            }}
                          >
                            <Edit size={14} /> Edit
                          </Link>
                          <button
                            onClick={() => handleDelete(workflow.id)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.5rem 0.75rem',
                              fontSize: '0.85rem',
                              color: 'var(--accent-rose)',
                              borderRadius: 'var(--radius-sm)',
                              border: 'none',
                              background: 'transparent',
                              cursor: 'pointer',
                              width: '100%',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--accent-rose-dim)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                            }}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
