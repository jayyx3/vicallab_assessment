'use client';

import { useUserData } from '@nhost/react';
import { useOrg } from '@/lib/org-context';
import { Settings, User, Copy, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

export default function SettingsPage() {
  const user = useUserData();
  const { currentOrg } = useOrg();
  const [copied, setCopied] = useState(false);

  const copyUserId = () => {
    if (user?.id) {
      navigator.clipboard.writeText(user.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      <div className="page-header">
        <div>
          <h1 style={{ fontSize: '1.5rem' }}>Settings</h1>
          <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Manage your account
          </p>
        </div>
      </div>

      <div className="page-content" style={{ maxWidth: '640px' }}>
        {/* Profile Card */}
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>
            <User size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '0.5rem' }} />
            Profile
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label className="label">Email</label>
              <div className="input" style={{ background: 'var(--bg-primary)', cursor: 'default' }}>
                {user?.email || '—'}
              </div>
            </div>

            <div>
              <label className="label">Display Name</label>
              <div className="input" style={{ background: 'var(--bg-primary)', cursor: 'default' }}>
                {user?.displayName || '—'}
              </div>
            </div>

            <div>
              <label className="label">User ID</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <div className="input" style={{
                  background: 'var(--bg-primary)',
                  cursor: 'default',
                  flex: 1,
                  fontFamily: 'monospace',
                  fontSize: '0.8rem',
                }}>
                  {user?.id || '—'}
                </div>
                <button className="btn btn-secondary btn-sm" onClick={copyUserId} title="Copy User ID">
                  {copied ? <CheckCircle2 size={14} color="var(--accent-emerald)" /> : <Copy size={14} />}
                </button>
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                Share this ID with org admins so they can add you to their organization
              </div>
            </div>
          </div>
        </div>

        {/* Current Org Info */}
        {currentOrg && (
          <div className="card">
            <h3 style={{ marginBottom: '1rem', fontSize: '1rem' }}>
              <Settings size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '0.5rem' }} />
              Current Organization
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-tertiary)' }}>Organization</span>
                <span style={{ fontWeight: 500 }}>{currentOrg.org.name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-tertiary)' }}>Your Role</span>
                <span className={`badge badge-${currentOrg.role}`}>{currentOrg.role}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-tertiary)' }}>Org ID</span>
                <span style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{currentOrg.org.id.substring(0, 12)}...</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
