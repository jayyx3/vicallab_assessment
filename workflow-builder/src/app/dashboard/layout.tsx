'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NhostProvider, useAuthenticationStatus, useUserData } from '@nhost/react';
import nhost from '@/lib/nhost';
import { OrgProvider, useOrg } from '@/lib/org-context';
import {
  Zap, LayoutDashboard, Workflow, Users, Settings,
  ChevronDown, LogOut, Building2, BarChart3,
} from 'lucide-react';
import { getQuotaPercentage, getQuotaColor } from '@/lib/utils';

function DashboardSidebar() {
  const pathname = usePathname();
  const { currentOrg, memberships, setCurrentOrg } = useOrg();
  const [orgDropdownOpen, setOrgDropdownOpen] = useState(false);
  const router = useRouter();

  const handleLogout = async () => {
    await nhost.auth.signOut();
    router.push('/');
  };

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/dashboard/workflows', label: 'Workflows', icon: Workflow },
    { href: '/dashboard/org', label: 'Organization', icon: Building2 },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
  ];

  const quotaPercentage = currentOrg
    ? getQuotaPercentage(currentOrg.org.quota_used, currentOrg.org.quota_limit)
    : 0;

  return (
    <div className="sidebar">
      {/* Logo */}
      <div className="sidebar-logo">
        <div style={{
          width: '32px',
          height: '32px',
          borderRadius: '8px',
          background: '#2563eb',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          <Zap size={18} color="white" />
        </div>
        <h2>FlowForge</h2>
      </div>

      {/* Org Switcher */}
      <div style={{ padding: '0.75rem' }}>
        <div
          className="org-switcher"
          onClick={() => setOrgDropdownOpen(!orgDropdownOpen)}
          id="org-switcher"
        >
          <div className="org-avatar">
            {currentOrg?.org.name.charAt(0).toUpperCase() || '?'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentOrg?.org.name || 'Select Org'}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'capitalize' }}>
              {currentOrg?.role || ''}
            </div>
          </div>
          <ChevronDown size={16} style={{
            color: 'var(--text-tertiary)',
            transition: 'transform var(--transition-fast)',
            transform: orgDropdownOpen ? 'rotate(180deg)' : 'none',
          }} />
        </div>

        {orgDropdownOpen && (
          <div className="animate-slide-down" style={{
            marginTop: '0.5rem',
            background: 'var(--bg-tertiary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
          }}>
            {memberships.map((m) => (
              <button
                key={m.org_id}
                onClick={() => {
                  setCurrentOrg(m.org_id);
                  setOrgDropdownOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  width: '100%',
                  padding: '0.625rem 0.75rem',
                  background: m.org_id === currentOrg?.org.id ? 'var(--accent-violet-dim)' : 'transparent',
                  border: 'none',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  textAlign: 'left',
                  transition: 'background var(--transition-fast)',
                }}
                onMouseEnter={(e) => {
                  if (m.org_id !== currentOrg?.org.id) {
                    e.currentTarget.style.background = 'var(--bg-glass-hover)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (m.org_id !== currentOrg?.org.id) {
                    e.currentTarget.style.background = 'transparent';
                  }
                }}
              >
                <div className="org-avatar" style={{ width: '24px', height: '24px', fontSize: '0.7rem' }}>
                  {m.org?.name?.charAt(0).toUpperCase() || '?'}
                </div>
                <span style={{ flex: 1 }}>{m.org?.name}</span>
                <span className={`badge badge-${m.role}`} style={{ fontSize: '0.65rem' }}>
                  {m.role}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">
        <div className="sidebar-section-title">Menu</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`sidebar-link ${isActive ? 'active' : ''}`}
              id={`nav-${item.label.toLowerCase()}`}
            >
              <Icon size={18} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Quota Indicator */}
      {currentOrg && (
        <div style={{ padding: '0.75rem', marginTop: 'auto' }}>
          <div className="card-glass" style={{ padding: '1rem' }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.5rem',
            }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 500 }}>
                <BarChart3 size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '0.25rem' }} />
                Quota Usage
              </span>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: getQuotaColor(quotaPercentage) }}>
                {quotaPercentage}%
              </span>
            </div>
            <div className="quota-bar">
              <div className="quota-fill" style={{
                width: `${quotaPercentage}%`,
                background: getQuotaColor(quotaPercentage),
              }} />
            </div>
            <div style={{
              fontSize: '0.7rem',
              color: 'var(--text-muted)',
              marginTop: '0.375rem',
            }}>
              {currentOrg.org.quota_used} / {currentOrg.org.quota_limit} runs used
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="sidebar-footer">
        <button
          onClick={handleLogout}
          className="sidebar-link"
          style={{ width: '100%', border: 'none', background: 'none', cursor: 'pointer' }}
          id="btn-logout"
        >
          <LogOut size={18} />
          Sign Out
        </button>
      </div>
    </div>
  );
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthenticationStatus();
  const user = useUserData();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/');
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <div className="loader loader-lg" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return null;
  }

  return (
    <OrgProvider userId={user.id}>
      <DashboardSidebar />
      <main className="main-content">
        {children}
      </main>
    </OrgProvider>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <NhostProvider nhost={nhost}>
      <AuthGuard>
        {children}
      </AuthGuard>
    </NhostProvider>
  );
}
