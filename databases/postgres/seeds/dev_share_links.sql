-- Development data only. Adds one owner, one map, and three share links (active, expired, revoked).
-- Stores token hashes only; the plaintext tokens are not kept anywhere. Never apply to production.

BEGIN;

INSERT INTO users (id, username, email, email_verified_at, display_name, plan_tier, created_at, updated_at)
VALUES ('5d0f0000-0000-4000-8000-000000000001', 'dev-owner', 'dev-owner@example.test', now(), 'Dev Owner', 'free', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO maps (id, name, owner_user_id, created_at)
VALUES ('5d0f0000-0000-4000-8000-000000000010', 'Dev share-link trip', '5d0f0000-0000-4000-8000-000000000001', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO share_links (id, map_id, label, token_hash, created_by, created_at, expires_at, revoked_at)
VALUES
    ('5d0f0000-0000-4000-8000-000000000101', '5d0f0000-0000-4000-8000-000000000010', 'Dev active link',
     'd22c65367d34d5655f5bc4438cabf96cec42fdd50ff0da3226c92387bf45a735',
     '5d0f0000-0000-4000-8000-000000000001', now() - interval '1 day', now() + interval '6 days', NULL),
    ('5d0f0000-0000-4000-8000-000000000102', '5d0f0000-0000-4000-8000-000000000010', 'Dev expired link',
     '75b1e26f137512d55c586f4b1c16047bb37e2844e11f250aef6b79e068fd293e',
     '5d0f0000-0000-4000-8000-000000000001', now() - interval '30 days', now() - interval '23 days', NULL),
    ('5d0f0000-0000-4000-8000-000000000103', '5d0f0000-0000-4000-8000-000000000010', 'Dev revoked link',
     'e7ec469d80f5e72bfa727210bdc7a5b95cea5c706addb8634cf6b15427dcc438',
     '5d0f0000-0000-4000-8000-000000000001', now() - interval '2 days', now() + interval '5 days', now() - interval '1 day')
ON CONFLICT (id) DO NOTHING;

COMMIT;
