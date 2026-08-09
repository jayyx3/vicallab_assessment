-- ============================================================================
-- SEED DATA — Two organizations with users for the Final Task demo
-- ============================================================================
-- NOTE: The user UUIDs here are placeholders. After nhost Auth creates real
-- users (via signup), update these user_id values to match the actual 
-- nhost auth user IDs. The org and workflow structure will already be in place.
-- ============================================================================

-- Organization A
INSERT INTO public.organizations (id, name, quota_limit, quota_used, quota_period_month, quota_period_year)
VALUES (
    'a0000000-0000-0000-0000-000000000001',
    'Org Alpha',
    100,
    0,
    EXTRACT(MONTH FROM NOW())::INTEGER,
    EXTRACT(YEAR FROM NOW())::INTEGER
);

-- Organization B
INSERT INTO public.organizations (id, name, quota_limit, quota_used, quota_period_month, quota_period_year)
VALUES (
    'b0000000-0000-0000-0000-000000000002',
    'Org Beta',
    50,
    0,
    EXTRACT(MONTH FROM NOW())::INTEGER,
    EXTRACT(YEAR FROM NOW())::INTEGER
);

-- NOTE: org_members will be inserted after users are created via nhost Auth.
-- The signup flow or admin script will handle linking users to orgs.
-- Example structure (replace UUIDs after signup):
--
-- Org A Members:
-- INSERT INTO public.org_members (org_id, user_id, role) VALUES
--   ('a0000000-0000-0000-0000-000000000001', '<alice-user-id>', 'owner'),
--   ('a0000000-0000-0000-0000-000000000001', '<bob-user-id>', 'editor'),
--   ('a0000000-0000-0000-0000-000000000001', '<carol-user-id>', 'viewer');
--
-- Org B Members:
-- INSERT INTO public.org_members (org_id, user_id, role) VALUES
--   ('b0000000-0000-0000-0000-000000000002', '<dave-user-id>', 'owner');
