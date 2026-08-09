'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type { Organization, OrgMember, OrgRole, OrgContext } from '@/lib/types';
import nhost from '@/lib/nhost';
import { GET_USER_MEMBERSHIPS } from '@/lib/graphql/queries';

interface OrgContextValue {
  currentOrg: OrgContext | null;
  memberships: OrgMember[];
  setCurrentOrg: (orgId: string) => void;
  refreshMemberships: () => Promise<void>;
  loading: boolean;
}

const OrgCtx = createContext<OrgContextValue>({
  currentOrg: null,
  memberships: [],
  setCurrentOrg: () => {},
  refreshMemberships: async () => {},
  loading: true,
});

export function useOrg() {
  return useContext(OrgCtx);
}

export function OrgProvider({ children, userId }: { children: React.ReactNode; userId: string }) {
  const [memberships, setMemberships] = useState<OrgMember[]>([]);
  const [currentOrgId, setCurrentOrgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchMemberships = useCallback(async () => {
    if (!userId) return;
    try {
      const { data, error } = await nhost.graphql.request(GET_USER_MEMBERSHIPS, {
        user_id: userId,
      });
      if (error) {
        console.error('Failed to fetch memberships:', error);
        return;
      }
      const members = data?.org_members || [];
      setMemberships(members);
      
      // Auto-select first org if none selected
      if (!currentOrgId && members.length > 0) {
        setCurrentOrgId(members[0].org_id);
      }
    } catch (err) {
      console.error('Error fetching memberships:', err);
    } finally {
      setLoading(false);
    }
  }, [userId, currentOrgId]);

  useEffect(() => {
    fetchMemberships();
  }, [fetchMemberships]);

  const currentOrg: OrgContext | null = currentOrgId
    ? (() => {
        const membership = memberships.find((m) => m.org_id === currentOrgId);
        if (!membership || !membership.org) return null;
        return {
          org: membership.org,
          membership,
          role: membership.role as OrgRole,
        };
      })()
    : null;

  return (
    <OrgCtx.Provider
      value={{
        currentOrg,
        memberships,
        setCurrentOrg: setCurrentOrgId,
        refreshMemberships: fetchMemberships,
        loading,
      }}
    >
      {children}
    </OrgCtx.Provider>
  );
}
