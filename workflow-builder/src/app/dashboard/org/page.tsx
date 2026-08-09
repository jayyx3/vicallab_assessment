'use client';

import { useEffect, useState } from 'react';
import { useOrg } from '@/lib/org-context';
import nhost from '@/lib/nhost';
import { GET_ORG_MEMBERS, GET_ORG_USAGE_STATS } from '@/lib/graphql/queries';
import {
  CREATE_ORGANIZATION, ADD_ORG_MEMBER, UPDATE_MEMBER_ROLE,
  REMOVE_ORG_MEMBER,
} from '@/lib/graphql/mutations';
import { canManageMembers, getQuotaPercentage, getQuotaColor, formatDate } from '@/lib/utils';
import type { OrgMember, OrgUsageStats, OrgRole } from '@/lib/types';
import { useUserData } from '@nhost/react';
import {
  Building2, Users, Plus, Trash2, Crown, Edit3,
  BarChart3, Activity, Clock, CheckCircle2, XCircle,
  TrendingUp, Shield,
} from 'lucide-react';

export default function OrgPage() {
  const { currentOrg, refreshMemberships } = useOrg();
  const user = useUserData();
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [stats, setStats] = useState<OrgUsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAddMember, setShowAddMember] = useState(false);
  const [newMemberUserId, setNewMemberUserId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<OrgRole>('viewer');
  const [addingMember, setAddingMember] = useState(false);

  // Create org form
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);

  const role = currentOrg?.role || 'viewer';
  const isOwner = canManageMembers(role);

  const fetchData = async () => {
    if (!currentOrg) return;
    setLoading(true);
    try {
      const [membersRes, statsRes] = await Promise.all([
        nhost.graphql.request(GET_ORG_MEMBERS, { org_id: currentOrg.org.id }),
        nhost.graphql.request(GET_ORG_USAGE_STATS, { org_id: currentOrg.org.id }),
      ]);
      if (membersRes.data?.org_members) setMembers(membersRes.data.org_members);
      if (statsRes.data?.org_usage_stats?.[0]) setStats(statsRes.data.org_usage_stats[0]);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [currentOrg]);

  const handleCreateOrg = async () => {
    if (!newOrgName.trim()) return;
    setCreatingOrg(true);
    try {
      const { data, error } = await nhost.graphql.request(CREATE_ORGANIZATION, {
        name: newOrgName.trim(),
        quota_limit: 100,
      });
      if (error) {
        console.error('Create org GraphQL error:', error);
        const msg = Array.isArray(error) ? error.map((e: { message?: string }) => e.message).join(', ') : (error as { message?: string }).message || JSON.stringify(error);
        alert(`Failed to create organization: ${msg}`);
        return;
      }
      // Add self as owner
      if (data?.insert_organizations_one?.id && user) {
        const { error: memberErr } = await nhost.graphql.request(ADD_ORG_MEMBER, {
          org_id: data.insert_organizations_one.id,
          user_id: user.id,
          role: 'owner',
        });
        if (memberErr) {
          console.error('Add org member error:', memberErr);
        }
      }
      setNewOrgName('');
      setShowCreateOrg(false);
      await refreshMemberships();
    } catch (err: unknown) {
      console.error('Create org catch error:', err);
      alert(`Error creating organization: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCreatingOrg(false);
    }
  };

  const handleAddMember = async () => {
    if (!currentOrg || !newMemberUserId.trim()) return;
    setAddingMember(true);
    try {
      const { error } = await nhost.graphql.request(ADD_ORG_MEMBER, {
        org_id: currentOrg.org.id,
        user_id: newMemberUserId.trim(),
        role: newMemberRole,
      });
      if (error) {
        console.error(error);
        alert('Failed to add member. Make sure the User ID is correct.');
        return;
      }
      setNewMemberUserId('');
      setShowAddMember(false);
      await fetchData();
    } catch (err) {
      console.error(err);
    } finally {
      setAddingMember(false);
    }
  };

  const handleUpdateRole = async (memberId: string, newRole: OrgRole) => {
    try {
      await nhost.graphql.request(UPDATE_MEMBER_ROLE, { id: memberId, role: newRole });
      await fetchData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!confirm('Are you sure you want to remove this member?')) return;
    try {
      await nhost.graphql.request(REMOVE_ORG_MEMBER, { id: memberId });
      await fetchData();
    } catch (err) {
      console.error(err);
    }
  };

  const quotaPercentage = currentOrg
    ? getQuotaPercentage(currentOrg.org.quota_used, currentOrg.org.quota_limit)
    : 0;

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.5rem' }}>Organization</h1>
          <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Manage {currentOrg?.org.name || 'your organization'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            className="btn btn-secondary"
            onClick={() => setShowCreateOrg(true)}
          >
            <Plus size={16} /> New Organization
          </button>
        </div>
      </div>

      <div className="page-content">
        {!currentOrg ? (
          <div className="empty-state card" style={{ minHeight: '300px' }}>
            <Building2 size={48} />
            <h3 style={{ marginTop: '1rem' }}>No Organization Selected</h3>
            <p style={{ marginBottom: '1.5rem' }}>Create or join an organization to get started.</p>
            <button className="btn btn-primary" onClick={() => setShowCreateOrg(true)}>
              <Plus size={16} /> Create Organization
            </button>
          </div>
        ) : (
          <>
            {/* Usage Stats */}
            <div className="grid-4" style={{ marginBottom: '2rem' }}>
              <div className="card animate-slide-up">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{
                    width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                    background: 'var(--accent-violet-dim)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <BarChart3 size={20} color="var(--accent-violet)" />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                      {stats?.total_runs_this_month || 0}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Runs This Month</div>
                  </div>
                </div>
              </div>

              <div className="card animate-slide-up" style={{ animationDelay: '50ms' }}>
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
                      {stats?.successful_runs_this_month || 0}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Successful</div>
                  </div>
                </div>
              </div>

              <div className="card animate-slide-up" style={{ animationDelay: '100ms' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{
                    width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                    background: 'var(--accent-rose-dim)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <XCircle size={20} color="var(--accent-rose)" />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                      {stats?.failed_runs_this_month || 0}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Failed</div>
                  </div>
                </div>
              </div>

              <div className="card animate-slide-up" style={{ animationDelay: '150ms' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{
                    width: '40px', height: '40px', borderRadius: 'var(--radius-md)',
                    background: 'var(--accent-blue-dim)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Clock size={20} color="var(--accent-blue)" />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                      {stats?.avg_run_duration_seconds ? `${stats.avg_run_duration_seconds}s` : '—'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>Avg Duration</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Quota */}
            <div className="card" style={{ marginBottom: '2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem' }}>Usage Quota</h3>
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: getQuotaColor(quotaPercentage) }}>
                  {quotaPercentage}%
                </span>
              </div>
              <div className="quota-bar" style={{ height: '12px', marginBottom: '0.5rem' }}>
                <div className="quota-fill" style={{
                  width: `${quotaPercentage}%`,
                  background: `linear-gradient(90deg, ${getQuotaColor(quotaPercentage)}, ${getQuotaColor(quotaPercentage)}aa)`,
                }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <span>{currentOrg.org.quota_used} used</span>
                <span>{currentOrg.org.quota_limit} limit</span>
              </div>
            </div>

            {/* Members */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <h3>Members ({members.length})</h3>
              {isOwner && (
                <button className="btn btn-secondary btn-sm" onClick={() => setShowAddMember(true)} id="btn-add-member">
                  <Plus size={14} /> Add Member
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {members.map((member) => (
                <div key={member.id} className="card" style={{
                  display: 'flex', alignItems: 'center', gap: '1rem', padding: '1rem',
                }}>
                  <div style={{
                    width: '40px', height: '40px', borderRadius: '50%',
                    background: member.role === 'owner' ? 'var(--gradient-primary)' :
                                member.role === 'editor' ? 'var(--accent-blue-dim)' : 'var(--bg-tertiary)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    {member.role === 'owner' ? <Crown size={18} color="white" /> :
                     member.role === 'editor' ? <Edit3 size={18} color="var(--accent-blue)" /> :
                     <Shield size={18} color="var(--text-tertiary)" />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                      {member.user_id === user?.id ? 'You' : member.user_id.substring(0, 8) + '...'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Joined {formatDate(member.created_at)}
                    </div>
                  </div>
                  <span className={`badge badge-${member.role}`}>
                    {member.role}
                  </span>
                  {isOwner && member.user_id !== user?.id && (
                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                      <select
                        className="input select"
                        value={member.role}
                        onChange={(e) => handleUpdateRole(member.id, e.target.value as OrgRole)}
                        style={{ width: '100px', fontSize: '0.8rem', padding: '0.375rem' }}
                      >
                        <option value="owner">Owner</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleRemoveMember(member.id)}
                      >
                        <Trash2 size={14} color="var(--accent-rose)" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Create Org Modal */}
      {showCreateOrg && (
        <div className="modal-overlay" onClick={() => setShowCreateOrg(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Create Organization</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowCreateOrg(false)}>✕</button>
            </div>
            <div>
              <label className="label">Organization Name</label>
              <input
                className="input"
                placeholder="e.g., Acme Corp"
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                id="input-org-name"
              />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowCreateOrg(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreateOrg} disabled={creatingOrg || !newOrgName.trim()}>
                {creatingOrg ? <span className="loader" style={{ width: '14px', height: '14px' }} /> : <Plus size={16} />}
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {showAddMember && (
        <div className="modal-overlay" onClick={() => setShowAddMember(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Member</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAddMember(false)}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label className="label">User ID</label>
                <input
                  className="input"
                  placeholder="Enter the user's UUID"
                  value={newMemberUserId}
                  onChange={(e) => setNewMemberUserId(e.target.value)}
                  id="input-member-userid"
                />
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  The user must have an account on this platform
                </div>
              </div>
              <div>
                <label className="label">Role</label>
                <select
                  className="input select"
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value as OrgRole)}
                  id="select-member-role"
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowAddMember(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleAddMember} disabled={addingMember || !newMemberUserId.trim()}>
                {addingMember ? <span className="loader" style={{ width: '14px', height: '14px' }} /> : <Plus size={16} />}
                Add Member
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
