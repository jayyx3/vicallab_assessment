-- ============================================================================
-- AI Agent Workflow Builder — Database Schema
-- ============================================================================
-- This migration creates the complete data model for a multi-tenant,
-- permission-gated workflow execution engine.
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ORGANIZATIONS
-- ============================================================================
CREATE TABLE public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    quota_limit INTEGER NOT NULL DEFAULT 100,
    quota_used INTEGER NOT NULL DEFAULT 0,
    quota_period_month INTEGER NOT NULL DEFAULT EXTRACT(MONTH FROM NOW())::INTEGER,
    quota_period_year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM NOW())::INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. ORG_MEMBERS
-- ============================================================================
CREATE TABLE public.org_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(org_id, user_id)
);

CREATE INDEX idx_org_members_user_id ON public.org_members(user_id);
CREATE INDEX idx_org_members_org_id ON public.org_members(org_id);

-- ============================================================================
-- 3. WORKFLOWS
-- ============================================================================
CREATE TABLE public.workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflows_org_id ON public.workflows(org_id);

-- ============================================================================
-- 4. WORKFLOW_STEPS
-- ============================================================================
CREATE TABLE public.workflow_steps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES public.workflows(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    step_type TEXT NOT NULL CHECK (step_type IN (
        'llm_call', 'http_request', 'db_write', 'notify',
        'conditional_branch', 'approval_gate'
    )),
    config JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(workflow_id, step_order)
);

CREATE INDEX idx_workflow_steps_workflow_id ON public.workflow_steps(workflow_id);

-- ============================================================================
-- 5. WORKFLOW_TRIGGERS
-- ============================================================================
CREATE TABLE public.workflow_triggers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES public.workflows(id) ON DELETE CASCADE,
    trigger_type TEXT NOT NULL CHECK (trigger_type IN (
        'manual', 'webhook', 'scheduled', 'db_event'
    )),
    config JSONB NOT NULL DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_triggers_workflow_id ON public.workflow_triggers(workflow_id);

-- ============================================================================
-- 6. WORKFLOW_RUNS
-- ============================================================================
CREATE TABLE public.workflow_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES public.workflows(id) ON DELETE CASCADE,
    triggered_by UUID,
    trigger_type TEXT NOT NULL DEFAULT 'manual',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending', 'running', 'paused', 'completed', 'failed'
    )),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_runs_workflow_id ON public.workflow_runs(workflow_id);
CREATE INDEX idx_workflow_runs_status ON public.workflow_runs(status);

-- ============================================================================
-- 7. STEP_RUNS
-- ============================================================================
CREATE TABLE public.step_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_run_id UUID NOT NULL REFERENCES public.workflow_runs(id) ON DELETE CASCADE,
    workflow_step_id UUID NOT NULL REFERENCES public.workflow_steps(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending', 'running', 'paused', 'completed', 'failed', 'skipped'
    )),
    input JSONB DEFAULT '{}',
    output JSONB DEFAULT '{}',
    error TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    approved_by UUID,
    approved_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_step_runs_workflow_run_id ON public.step_runs(workflow_run_id);
CREATE INDEX idx_step_runs_status ON public.step_runs(status);

-- ============================================================================
-- 8. WATCHED_EVENTS (for db_event trigger demo)
-- ============================================================================
CREATE TABLE public.watched_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    payload JSONB DEFAULT '{}',
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_watched_events_org_id ON public.watched_events(org_id);

-- ============================================================================
-- 9. COMPUTED VIEW — org_usage_stats
-- ============================================================================
CREATE OR REPLACE VIEW public.org_usage_stats AS
SELECT
    o.id AS org_id,
    o.name AS org_name,
    o.quota_limit,
    o.quota_used,
    (o.quota_limit - o.quota_used) AS quota_remaining,
    COALESCE(
        AVG(
            CASE
                WHEN wr.completed_at IS NOT NULL AND wr.started_at IS NOT NULL
                THEN EXTRACT(EPOCH FROM (wr.completed_at - wr.started_at))
            END
        ),
        0
    )::NUMERIC(10,2) AS avg_run_duration_seconds,
    COUNT(wr.id) FILTER (
        WHERE EXTRACT(MONTH FROM wr.created_at) = EXTRACT(MONTH FROM NOW())
        AND EXTRACT(YEAR FROM wr.created_at) = EXTRACT(YEAR FROM NOW())
    ) AS total_runs_this_month,
    COUNT(wr.id) FILTER (
        WHERE wr.status = 'completed'
        AND EXTRACT(MONTH FROM wr.created_at) = EXTRACT(MONTH FROM NOW())
        AND EXTRACT(YEAR FROM wr.created_at) = EXTRACT(YEAR FROM NOW())
    ) AS successful_runs_this_month,
    COUNT(wr.id) FILTER (
        WHERE wr.status = 'failed'
        AND EXTRACT(MONTH FROM wr.created_at) = EXTRACT(MONTH FROM NOW())
        AND EXTRACT(YEAR FROM wr.created_at) = EXTRACT(YEAR FROM NOW())
    ) AS failed_runs_this_month
FROM public.organizations o
LEFT JOIN public.workflows w ON w.org_id = o.id
LEFT JOIN public.workflow_runs wr ON wr.workflow_id = w.id
GROUP BY o.id, o.name, o.quota_limit, o.quota_used;

-- ============================================================================
-- 10. AUTO-UPDATE updated_at TRIGGER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_organizations_updated_at
    BEFORE UPDATE ON public.organizations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_workflows_updated_at
    BEFORE UPDATE ON public.workflows
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_workflow_steps_updated_at
    BEFORE UPDATE ON public.workflow_steps
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
