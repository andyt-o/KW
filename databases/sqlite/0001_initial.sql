-- 0001_initial.sql
-- Development and unit-test schema for Wayfinder (SQLite).
-- Mirrors docs/schema-plan.md. Production uses PostgreSQL with PostGIS
-- (databases/postgres/), so PostGIS types and GiST indexes are replaced here
-- by plain REAL latitude and longitude columns.
--
-- Conventions:
--   ids           TEXT (UUID string)
--   timestamps    TEXT (ISO 8601, UTC)
--   booleans      INTEGER (0 or 1)
--   binary data   BLOB
--   tables        STRICT (SQLite 3.37 or newer)
--
-- Map items carry no author reference (24.18.1). User links are limited to
-- audit_log, reviews, chat messages, comments, access requests, votes, polls,
-- and proposals. Those links are cleared when the user is anonymised (24.18.4).
--
-- Foreign keys are enforced only while PRAGMA foreign_keys = ON. SQLite resets
-- this per connection, so every connection must run it on open.
--
-- Rollback: drop the tables in reverse dependency order, or delete the
-- database file. This migration has not been merged, so it is edited in place.

PRAGMA foreign_keys = ON;

-- Accounts and guests -------------------------------------------------------
-- A guest is a users row with no email. An account has an email.
-- Username and email are compared case-insensitively. PostgreSQL uses a
-- lowercase unique index for the same rule.

CREATE TABLE users (
    id                  TEXT PRIMARY KEY,
    username            TEXT UNIQUE COLLATE NOCASE,
    username_changed_at TEXT,
    email               TEXT UNIQUE COLLATE NOCASE,
    email_verified_at   TEXT,
    password_hash       TEXT,
    display_name        TEXT,
    profile_icon        TEXT,
    profile_visibility  TEXT NOT NULL DEFAULT 'public'
                        CHECK (profile_visibility IN ('public', 'private')),
    plan_tier           TEXT NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'paid')),
    converted_at        TEXT,
    deletion_mode       TEXT CHECK (deletion_mode IN ('keep', 'anonymise')),
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    deleted_at          TEXT,
    CHECK (email IS NULL OR username IS NOT NULL)
) STRICT;

CREATE TABLE user_preferences (
    user_id                     TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    theme                       TEXT NOT NULL DEFAULT 'notebook'
                                CHECK (theme IN ('notebook', 'professional')),
    color_mode                  TEXT NOT NULL DEFAULT 'light'
                                CHECK (color_mode IN ('light', 'dark', 'system')),
    accent_color                TEXT NOT NULL DEFAULT 'preset-1'
                                CHECK (accent_color IN ('preset-1', 'preset-2', 'preset-3', 'preset-4', 'preset-5')),
    font_family                 TEXT NOT NULL DEFAULT 'fraunces-inter'
                                CHECK (font_family IN ('fraunces-inter', 'system')),
    zoom                        REAL NOT NULL DEFAULT 1.0
                                CHECK (zoom IN (0.9, 1.0, 1.1, 1.25, 1.5)),
    text_size                   TEXT NOT NULL DEFAULT 'default'
                                CHECK (text_size IN ('small', 'default', 'large')),
    density                     TEXT NOT NULL DEFAULT 'comfortable'
                                CHECK (density IN ('comfortable', 'compact')),
    plan_format                 TEXT NOT NULL DEFAULT 'paper'
                                CHECK (plan_format IN ('paper', 'canvas')),
    annotation_style            TEXT NOT NULL DEFAULT 'sticky'
                                CHECK (annotation_style IN ('sticky', 'flat')),
    show_stickers               INTEGER NOT NULL DEFAULT 1 CHECK (show_stickers IN (0, 1)),
    default_annotation_color    TEXT NOT NULL DEFAULT 'neutral'
                                CHECK (default_annotation_color IN (
                                    'neutral', 'pastel-yellow', 'pastel-blue',
                                    'pastel-green', 'pastel-pink', 'pastel-purple'
                                )),
    map_style                   TEXT,
    map_mode                    TEXT NOT NULL DEFAULT 'standard'
                                CHECK (map_mode IN ('standard', 'dataSaver')),
    respect_device_data_saver   INTEGER NOT NULL DEFAULT 1 CHECK (respect_device_data_saver IN (0, 1)),
    show_map_labels             INTEGER NOT NULL DEFAULT 1 CHECK (show_map_labels IN (0, 1)),
    route_line_style            TEXT NOT NULL DEFAULT 'solid'
                                CHECK (route_line_style IN ('solid', 'dashed')),
    reduced_motion              TEXT NOT NULL DEFAULT 'system'
                                CHECK (reduced_motion IN ('on', 'off', 'system')),
    high_contrast               INTEGER NOT NULL DEFAULT 0 CHECK (high_contrast IN (0, 1)),
    focus_ring                  TEXT NOT NULL DEFAULT 'default'
                                CHECK (focus_ring IN ('default', 'thick')),
    locale                      TEXT NOT NULL DEFAULT 'system',
    timezone                    TEXT,
    time_format                 TEXT NOT NULL DEFAULT '24h'
                                CHECK (time_format IN ('12h', '24h')),
    date_format                 TEXT NOT NULL DEFAULT 'day_first'
                                CHECK (date_format IN ('day_first', 'month_first')),
    units                       TEXT NOT NULL DEFAULT 'metric' CHECK (units IN ('metric', 'imperial'))
) STRICT;

CREATE TABLE notification_preferences (
    user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    channel       TEXT NOT NULL CHECK (channel IN ('email', 'push', 'sms')),
    topic         TEXT NOT NULL,
    enabled       INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    urgent        INTEGER NOT NULL DEFAULT 0 CHECK (urgent IN (0, 1)),
    PRIMARY KEY (user_id, channel, topic)
) STRICT;

-- Account sessions only. Guests never hold a session (see map_access_tokens).
CREATE TABLE sessions (
    id            TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash    TEXT NOT NULL UNIQUE,
    created_at    TEXT NOT NULL,
    expires_at    TEXT NOT NULL,
    last_seen_at  TEXT,
    revoked_at    TEXT,
    user_agent    TEXT
) STRICT;
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Maps, roles, and membership -----------------------------------------------

-- The owner FK has no cascade on purpose. A user with an owned map must
-- transfer ownership (24.13) before the user row can be removed.
CREATE TABLE maps (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    owner_user_id       TEXT NOT NULL REFERENCES users (id),
    default_theme       TEXT NOT NULL DEFAULT 'notebook'
                        CHECK (default_theme IN ('notebook', 'professional')),
    storage_bytes_used  INTEGER NOT NULL DEFAULT 0 CHECK (storage_bytes_used >= 0),
    chat_window_days    INTEGER CHECK (chat_window_days IS NULL OR chat_window_days > 0),
    chat_message_count  INTEGER CHECK (chat_message_count IS NULL OR chat_message_count > 0),
    visibility          TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
    showcased_at        TEXT,
    created_at          TEXT NOT NULL,
    deleted_at          TEXT
) STRICT;
CREATE INDEX maps_owner_idx ON maps (owner_user_id);

-- One source of authority per member: map_members.map_role_id. Every member can vote.
-- Each can_edit_* flag also allows deleting that item type; deleted items go to trash.
-- can_propose sends changes to the proposal queue. can_moderate covers map settings and comment moderation.
CREATE TABLE map_roles (
    id                   TEXT PRIMARY KEY,
    map_id               TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    name                 TEXT NOT NULL,
    default_slot         TEXT CHECK (default_slot IN ('owner', 'editor', 'proposer', 'viewer')),
    can_view             INTEGER NOT NULL DEFAULT 1 CHECK (can_view IN (0, 1)),
    can_propose          INTEGER NOT NULL DEFAULT 0 CHECK (can_propose IN (0, 1)),
    can_edit_plan        INTEGER NOT NULL DEFAULT 0 CHECK (can_edit_plan IN (0, 1)),
    can_edit_stops       INTEGER NOT NULL DEFAULT 0 CHECK (can_edit_stops IN (0, 1)),
    can_edit_routes      INTEGER NOT NULL DEFAULT 0 CHECK (can_edit_routes IN (0, 1)),
    can_edit_media       INTEGER NOT NULL DEFAULT 0 CHECK (can_edit_media IN (0, 1)),
    can_chat             INTEGER NOT NULL DEFAULT 0 CHECK (can_chat IN (0, 1)),
    can_accept_proposals INTEGER NOT NULL DEFAULT 0 CHECK (can_accept_proposals IN (0, 1)),
    can_moderate         INTEGER NOT NULL DEFAULT 0 CHECK (can_moderate IN (0, 1)),
    can_remove_members   INTEGER NOT NULL DEFAULT 0 CHECK (can_remove_members IN (0, 1)),
    can_invite           INTEGER NOT NULL DEFAULT 0 CHECK (can_invite IN (0, 1)),
    can_view_audit_log   INTEGER NOT NULL DEFAULT 0 CHECK (can_view_audit_log IN (0, 1)),
    UNIQUE (map_id, name),
    UNIQUE (id, map_id)
) STRICT;
CREATE UNIQUE INDEX map_roles_default_slot_uidx ON map_roles (map_id, default_slot) WHERE default_slot IS NOT NULL;

-- Every identity on a map, account or guest. Guest names are unique per map.
-- The composite FK keeps a member's role inside the same map.
CREATE TABLE map_members (
    map_id              TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    user_id             TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    map_role_id         TEXT NOT NULL,
    guest_name          TEXT,
    guest_password_hash TEXT,
    joined_at           TEXT NOT NULL,
    last_accessed_at    TEXT,
    removed_at          TEXT,
    PRIMARY KEY (map_id, user_id),
    UNIQUE (map_id, guest_name),
    CHECK (guest_password_hash IS NULL OR guest_name IS NOT NULL),
    FOREIGN KEY (map_role_id, map_id) REFERENCES map_roles (id, map_id)
) STRICT;
CREATE INDEX map_members_user_access_idx ON map_members (user_id, last_accessed_at);

-- Guest return tokens for one membership. Count against the map session quota.
CREATE TABLE map_access_tokens (
    id            TEXT PRIMARY KEY,
    map_id        TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    token_hash    TEXT NOT NULL UNIQUE,
    created_at    TEXT NOT NULL,
    expires_at    TEXT NOT NULL,
    revoked_at    TEXT,
    FOREIGN KEY (map_id, user_id) REFERENCES map_members (map_id, user_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX map_access_tokens_member_idx ON map_access_tokens (map_id, user_id);

CREATE TABLE invitations (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    kind            TEXT NOT NULL CHECK (kind IN ('single_use', 'open', 'view_only')),
    map_role_id     TEXT NOT NULL,
    token_hash      TEXT NOT NULL UNIQUE,
    created_at      TEXT NOT NULL,
    expires_at      TEXT NOT NULL,
    revoked_at      TEXT,
    used_count      INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    UNIQUE (id, map_id),
    FOREIGN KEY (map_role_id, map_id) REFERENCES map_roles (id, map_id)
) STRICT;
CREATE INDEX invitations_map_idx ON invitations (map_id);

CREATE TABLE share_links (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    label           TEXT CHECK (label IS NULL OR length(label) <= 80),
    token_hash      TEXT NOT NULL UNIQUE
                    CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
    created_by      TEXT REFERENCES users (id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    expires_at      TEXT NOT NULL,
    revoked_at      TEXT,
    CHECK (expires_at > created_at)
) STRICT;
CREATE INDEX share_links_map_idx ON share_links (map_id);

CREATE TABLE join_requests (
    id              TEXT PRIMARY KEY,
    invitation_id   TEXT NOT NULL REFERENCES invitations (id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
    created_at      TEXT NOT NULL,
    decided_at      TEXT
) STRICT;
CREATE INDEX join_requests_invitation_idx ON join_requests (invitation_id, status);
CREATE INDEX join_requests_user_idx ON join_requests (user_id);
CREATE UNIQUE INDEX join_requests_one_pending_idx
    ON join_requests (invitation_id, user_id) WHERE status = 'pending';

-- Ownership transfer queue (24.13). Position follows the owner's choice,
-- then the descendant editor list. At most one offer per map can be accepted.
CREATE TABLE ownership_offers (
    id                  TEXT PRIMARY KEY,
    map_id              TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    recipient_user_id   TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    position            INTEGER NOT NULL CHECK (position >= 1),
    status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'deleted')),
    offered_at          TEXT NOT NULL,
    expires_at          TEXT NOT NULL,
    decided_at          TEXT,
    UNIQUE (map_id, position)
) STRICT;
CREATE INDEX ownership_offers_inbox_idx ON ownership_offers (recipient_user_id, status);
CREATE UNIQUE INDEX ownership_offers_one_accepted_idx
    ON ownership_offers (map_id) WHERE status = 'accepted';

-- Shared plan (Yjs) ---------------------------------------------------------

CREATE TABLE document_updates (
    map_id      TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    seq         INTEGER NOT NULL,
    update_data BLOB NOT NULL,
    created_at  TEXT NOT NULL,
    PRIMARY KEY (map_id, seq)
) STRICT;

CREATE TABLE document_snapshots (
    map_id      TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    seq         INTEGER NOT NULL,
    state       BLOB NOT NULL,
    created_at  TEXT NOT NULL,
    PRIMARY KEY (map_id, seq)
) STRICT;

-- Map items (no author reference) -------------------------------------------

CREATE TABLE pins (
    id                      TEXT PRIMARY KEY,
    map_id                  TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    latitude                REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude               REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    lamport                 INTEGER NOT NULL DEFAULT 0 CHECK (lamport >= 0),
    last_writer_client_id   INTEGER,
    payload                 TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload)),
    created_at              TEXT NOT NULL,
    updated_at              TEXT NOT NULL
) STRICT;
CREATE INDEX pins_map_idx ON pins (map_id);

CREATE TABLE places (
    id                  TEXT PRIMARY KEY,
    provider            TEXT NOT NULL,
    provider_place_id   TEXT NOT NULL,
    name                TEXT NOT NULL,
    address             TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(address)),
    latitude            REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude           REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    fetched_at          TEXT NOT NULL,
    UNIQUE (provider, provider_place_id)
) STRICT;

CREATE TABLE stops (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    place_id        TEXT REFERENCES places (id) ON DELETE SET NULL,
    label           TEXT,
    scheduled_at    TEXT,
    timezone        TEXT,
    section         TEXT,
    created_at      TEXT NOT NULL,
    UNIQUE (id, map_id)
) STRICT;
CREATE INDEX stops_map_idx ON stops (map_id);

-- Both stops must belong to map_id, and a stop cannot route to itself.
CREATE TABLE route_options (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    from_stop_id    TEXT NOT NULL,
    to_stop_id      TEXT NOT NULL,
    mode            TEXT NOT NULL CHECK (mode IN ('walk', 'vehicle', 'bus', 'train', 'plane')),
    duration_s      INTEGER CHECK (duration_s >= 0),
    distance_m      INTEGER CHECK (distance_m >= 0),
    provider        TEXT NOT NULL,
    fetched_at      TEXT NOT NULL,
    is_preferred    INTEGER NOT NULL DEFAULT 0 CHECK (is_preferred IN (0, 1)),
    geometry_json   TEXT,
    CHECK (from_stop_id <> to_stop_id),
    FOREIGN KEY (from_stop_id, map_id) REFERENCES stops (id, map_id) ON DELETE CASCADE,
    FOREIGN KEY (to_stop_id, map_id) REFERENCES stops (id, map_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE uploads (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    storage_key     TEXT NOT NULL UNIQUE,
    width           INTEGER NOT NULL CHECK (width >= 1),
    height          INTEGER NOT NULL CHECK (height >= 1),
    bytes           INTEGER NOT NULL CHECK (bytes >= 0),
    created_at      TEXT NOT NULL,
    trashed_at      TEXT
) STRICT;
CREATE INDEX uploads_map_idx ON uploads (map_id);

-- Chat room (one per map). Pinned messages never expire.
CREATE TABLE chat_messages (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    sender_user_id  TEXT REFERENCES users (id) ON DELETE SET NULL,
    body            TEXT NOT NULL,
    pinned          INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
    created_at      TEXT NOT NULL,
    bytes           INTEGER NOT NULL DEFAULT 0 CHECK (bytes >= 0)
) STRICT;
CREATE INDEX chat_messages_map_idx ON chat_messages (map_id, created_at);

-- Proposals -----------------------------------------------------------------
-- proposed_by and decided_by are cleared when that user is anonymised (24.18.4).

CREATE TABLE proposals (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    proposed_by     TEXT REFERENCES users (id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')),
    created_at      TEXT NOT NULL,
    decided_at      TEXT,
    decided_by      TEXT REFERENCES users (id) ON DELETE SET NULL,
    expires_at      TEXT NOT NULL
) STRICT;
CREATE INDEX proposals_map_status_idx ON proposals (map_id, status);

CREATE TABLE proposal_updates (
    proposal_id         TEXT NOT NULL REFERENCES proposals (id) ON DELETE CASCADE,
    seq                 INTEGER NOT NULL,
    update_data         BLOB NOT NULL,
    target_element_id   TEXT,
    PRIMARY KEY (proposal_id, seq)
) STRICT;

-- Polls ---------------------------------------------------------------------
-- created_by is cleared when that user is anonymised (24.18.4).

CREATE TABLE polls (
    id              TEXT PRIMARY KEY,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    question        TEXT NOT NULL,
    visibility      TEXT NOT NULL DEFAULT 'members' CHECK (visibility IN ('members', 'public')),
    created_by      TEXT REFERENCES users (id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL,
    closes_at       TEXT,
    UNIQUE (id, map_id)
) STRICT;
CREATE INDEX polls_map_idx ON polls (map_id);

CREATE TABLE poll_options (
    id           TEXT PRIMARY KEY,
    poll_id      TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
    label        TEXT NOT NULL,
    allow_guests INTEGER NOT NULL DEFAULT 0 CHECK (allow_guests IN (0, 1)),
    UNIQUE (id, poll_id)
) STRICT;
CREATE INDEX poll_options_poll_idx ON poll_options (poll_id);

-- Optional role restriction per option. An option with no rows here can be
-- voted on by every member. The app checks the voter's role against these rows.
CREATE TABLE poll_option_roles (
    option_id       TEXT NOT NULL,
    poll_id         TEXT NOT NULL,
    map_id          TEXT NOT NULL,
    map_role_id     TEXT NOT NULL,
    PRIMARY KEY (option_id, map_role_id),
    FOREIGN KEY (option_id, poll_id) REFERENCES poll_options (id, poll_id) ON DELETE CASCADE,
    FOREIGN KEY (poll_id, map_id) REFERENCES polls (id, map_id) ON DELETE CASCADE,
    FOREIGN KEY (map_role_id, map_id) REFERENCES map_roles (id, map_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX poll_option_roles_role_idx ON poll_option_roles (map_role_id);

-- Votes link to user_id, never to a display name. The composite FK keeps the
-- option inside the same poll.
CREATE TABLE votes (
    poll_id     TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
    option_id   TEXT NOT NULL,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    PRIMARY KEY (poll_id, user_id),
    FOREIGN KEY (option_id, poll_id) REFERENCES poll_options (id, poll_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX votes_option_idx ON votes (option_id);

CREATE TABLE tiebreaks (
    id                  TEXT PRIMARY KEY,
    poll_id             TEXT NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
    method              TEXT NOT NULL,
    seed_commitment     TEXT NOT NULL,
    seed_revealed       TEXT,
    result              TEXT,
    created_at          TEXT NOT NULL
) STRICT;

-- Reviews and promotions (user-linked content) ------------------------------

CREATE TABLE ratings (
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    place_id    TEXT NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    score       INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
    created_at  TEXT NOT NULL,
    PRIMARY KEY (user_id, place_id)
) STRICT;
CREATE INDEX ratings_place_idx ON ratings (place_id);

CREATE TABLE reviews (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT REFERENCES users (id) ON DELETE SET NULL,
    place_id            TEXT NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    body                TEXT NOT NULL,
    visibility          TEXT NOT NULL DEFAULT 'trip'
                        CHECK (visibility IN ('trip', 'public')),
    moderation_state    TEXT NOT NULL DEFAULT 'visible'
                        CHECK (moderation_state IN ('visible', 'hidden_from_front_page', 'removed')),
    created_at          TEXT NOT NULL
) STRICT;
CREATE INDEX reviews_place_visible_idx ON reviews (place_id, visibility, moderation_state);

CREATE TABLE external_review_sources (
    id          TEXT PRIMARY KEY,
    place_id    TEXT NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    source      TEXT NOT NULL,
    url         TEXT NOT NULL,
    licence     TEXT NOT NULL,
    fetched_at  TEXT NOT NULL
) STRICT;

CREATE TABLE promotions (
    id              TEXT PRIMARY KEY,
    place_id        TEXT NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    url             TEXT,
    valid_from      TEXT,
    valid_to        TEXT,
    source_type     TEXT NOT NULL CHECK (source_type IN ('external_api', 'user_feed', 'llm_search')),
    source_ref      TEXT
) STRICT;

-- Public maps: comments and access requests --------------------------------
-- Comments and access requests apply only to maps with visibility = 'public'.
-- The app enforces that check. Comments are separate from the member chat.

CREATE TABLE map_comments (
    id                  TEXT PRIMARY KEY,
    map_id              TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    user_id             TEXT REFERENCES users (id) ON DELETE SET NULL,
    body                TEXT NOT NULL,
    moderation_state    TEXT NOT NULL DEFAULT 'visible'
                        CHECK (moderation_state IN ('visible', 'hidden')),
    created_at          TEXT NOT NULL
) STRICT;
CREATE INDEX map_comments_map_idx ON map_comments (map_id, created_at);

-- A viewer asks for a higher role. Approved by a member with can_invite.
CREATE TABLE access_requests (
    id                      TEXT PRIMARY KEY,
    map_id                  TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    user_id                 TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    requested_map_role_id   TEXT NOT NULL,
    status                  TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'approved', 'declined', 'withdrawn', 'expired')),
    created_at              TEXT NOT NULL,
    expires_at              TEXT NOT NULL,
    decided_at              TEXT,
    decided_by              TEXT REFERENCES users (id) ON DELETE SET NULL,
    FOREIGN KEY (requested_map_role_id, map_id) REFERENCES map_roles (id, map_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX access_requests_map_status_idx ON access_requests (map_id, status);
CREATE UNIQUE INDEX access_requests_one_pending_idx
    ON access_requests (map_id, user_id) WHERE status = 'pending';

-- Trash, revisions, archive, audit log --------------------------------------

CREATE TABLE trash_items (
    id          TEXT PRIMARY KEY,
    map_id      TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    item_type   TEXT NOT NULL,
    item_ref    TEXT NOT NULL,
    payload     BLOB,
    size_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    trashed_at  TEXT NOT NULL,
    purge_at    TEXT NOT NULL
) STRICT;
CREATE INDEX trash_items_purge_idx ON trash_items (purge_at);
CREATE INDEX trash_items_map_idx ON trash_items (map_id);

CREATE TABLE revisions (
    id          TEXT PRIMARY KEY,
    map_id      TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    element_id  TEXT NOT NULL,
    version     INTEGER NOT NULL CHECK (version >= 1),
    payload     BLOB NOT NULL,
    created_at  TEXT NOT NULL,
    UNIQUE (map_id, element_id, version)
) STRICT;
CREATE INDEX revisions_map_idx ON revisions (map_id);

CREATE TABLE archive_items (
    id          TEXT PRIMARY KEY,
    map_id      TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    item_type   TEXT NOT NULL,
    item_ref    TEXT NOT NULL,
    size_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    archived_at TEXT NOT NULL
) STRICT;

-- actor_label holds the masked label once a user is anonymised (24.10.3).
CREATE TABLE audit_log (
    id              TEXT PRIMARY KEY,
    map_id          TEXT REFERENCES maps (id) ON DELETE CASCADE,
    actor_user_id   TEXT REFERENCES users (id) ON DELETE SET NULL,
    actor_label     TEXT,
    action          TEXT NOT NULL,
    target_type     TEXT,
    target_id       TEXT,
    detail          TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(detail)),
    created_at      TEXT NOT NULL
) STRICT;
CREATE INDEX audit_log_map_idx ON audit_log (map_id, created_at);

-- Notifications, contact, and the email buffer ------------------------------
-- email_outbox is a queue. A row is deleted once sent, and the oldest queued
-- rows are deleted when the buffer exceeds its capacity (24.14.9).

CREATE TABLE email_outbox (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject     TEXT NOT NULL,
    body        TEXT NOT NULL,
    urgent      INTEGER NOT NULL DEFAULT 0 CHECK (urgent IN (0, 1)),
    status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending')),
    attempts    INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    created_at  TEXT NOT NULL
) STRICT;
CREATE INDEX email_outbox_queue_idx ON email_outbox (status, created_at);

CREATE TABLE push_subscriptions (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint    TEXT NOT NULL UNIQUE,
    keys        TEXT NOT NULL CHECK (json_valid(keys)),
    created_at  TEXT NOT NULL
) STRICT;

CREATE TABLE unsubscribe_tokens (
    token_hash  TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    used_at     TEXT
) STRICT;

-- Agents --------------------------------------------------------------------

-- One agent client per account. Guests cannot hold one (trigger below).
-- Daily run limits come from agent_quotas, keyed by users.plan_tier.
CREATE TABLE api_clients (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    UNIQUE (id, user_id)
) STRICT;

CREATE TRIGGER api_clients_account_only
BEFORE INSERT ON api_clients
WHEN (SELECT email FROM users WHERE id = NEW.user_id) IS NULL
BEGIN
    SELECT RAISE(ABORT, 'agents are available to account users only');
END;

-- Limits per plan tier (docs/plans.md). Byte limits count stored text only.
-- runs_per_day counts agent_runs for the requester in the current UTC day.
-- monthly_model_allowance_micro_usd applies only to runs on Wayfinder's key.
CREATE TABLE agent_quotas (
    plan_tier                           TEXT PRIMARY KEY CHECK (plan_tier IN ('free', 'paid')),
    runs_per_day                        INTEGER NOT NULL CHECK (runs_per_day >= 0),
    max_chat_bytes                      INTEGER NOT NULL CHECK (max_chat_bytes > 0),
    max_map_bytes                       INTEGER NOT NULL CHECK (max_map_bytes > 0),
    monthly_model_allowance_micro_usd   INTEGER NOT NULL CHECK (monthly_model_allowance_micro_usd >= 0)
) STRICT;

INSERT INTO agent_quotas (plan_tier, runs_per_day, max_chat_bytes, max_map_bytes, monthly_model_allowance_micro_usd)
VALUES
    ('free', 50, 204800, 52428800, 0),
    ('paid', 50, 1048576, 262144000, 1000000);

CREATE TABLE agent_grants (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    map_id          TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    api_client_id   TEXT NOT NULL,
    role            TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
    granted_at      TEXT NOT NULL,
    revoked_at      TEXT,
    FOREIGN KEY (api_client_id, user_id) REFERENCES api_clients (id, user_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX agent_grants_user_idx ON agent_grants (user_id);
CREATE INDEX agent_grants_map_idx ON agent_grants (map_id);
CREATE UNIQUE INDEX agent_grants_one_active_idx
    ON agent_grants (user_id, map_id, api_client_id) WHERE revoked_at IS NULL;

-- One row per agent run. Holds counts and identifiers only: no prompt or
-- response text. requested_by is cleared when that user is anonymised (24.18.4).
-- map_id is NULL only for discover_assist runs. key_source 'wayfinder' runs
-- count against monthly_model_allowance_micro_usd; 'byok' runs do not.
CREATE TABLE agent_runs (
    id                  TEXT PRIMARY KEY,
    map_id              TEXT REFERENCES maps (id) ON DELETE CASCADE,
    kind                TEXT NOT NULL DEFAULT 'map_assist'
                        CHECK (kind IN ('map_assist', 'discover_assist')),
    key_source          TEXT NOT NULL DEFAULT 'wayfinder'
                        CHECK (key_source IN ('wayfinder', 'byok')),
    api_client_id       TEXT REFERENCES api_clients (id) ON DELETE SET NULL,
    requested_by        TEXT REFERENCES users (id) ON DELETE SET NULL,
    status              TEXT NOT NULL
                        CHECK (status IN ('running', 'succeeded', 'failed', 'cancelled')),
    model               TEXT NOT NULL,
    prompt_tokens       INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens   INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    tool_calls          INTEGER NOT NULL DEFAULT 0 CHECK (tool_calls >= 0),
    search_calls        INTEGER NOT NULL DEFAULT 0 CHECK (search_calls >= 0),
    cost_micro_usd      INTEGER NOT NULL DEFAULT 0 CHECK (cost_micro_usd >= 0),
    error_code          TEXT,
    started_at          TEXT NOT NULL,
    finished_at         TEXT,
    CHECK (kind <> 'map_assist' OR map_id IS NOT NULL)
) STRICT;
CREATE INDEX agent_runs_map_idx ON agent_runs (map_id, started_at);
CREATE INDEX agent_runs_requester_idx ON agent_runs (requested_by, started_at);
CREATE INDEX agent_runs_monthly_allowance_idx ON agent_runs (requested_by, key_source, started_at);

CREATE TRIGGER agent_runs_account_only
BEFORE INSERT ON agent_runs
WHEN NEW.requested_by IS NULL
     OR (SELECT email FROM users WHERE id = NEW.requested_by) IS NULL
BEGIN
    SELECT RAISE(ABORT, 'agent runs require an account user');
END;

-- Agent chats are private to the user. Each chat is one conversation on a map.
-- The app trims the oldest turns across all of a user's chats to stay within
-- agent_quotas.max_chat_bytes. Chats are deleted with the user.
CREATE TABLE agent_chats (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    map_id      TEXT NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    title       TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
) STRICT;
CREATE INDEX agent_chats_user_idx ON agent_chats (user_id, updated_at);
CREATE INDEX agent_chats_map_idx ON agent_chats (map_id);

-- body_bytes is the UTF-8 byte length of body, summed for the storage limit.
CREATE TABLE agent_chat_turns (
    chat_id     TEXT NOT NULL REFERENCES agent_chats (id) ON DELETE CASCADE,
    seq         INTEGER NOT NULL CHECK (seq >= 1),
    role        TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    body        TEXT NOT NULL,
    body_bytes  INTEGER NOT NULL CHECK (body_bytes >= 0),
    created_at  TEXT NOT NULL,
    PRIMARY KEY (chat_id, seq)
) STRICT;
CREATE INDEX agent_chat_turns_created_idx ON agent_chat_turns (created_at);

-- Stripe subscription identifiers and access state; no card details are stored.
CREATE TABLE billing_subscriptions (
    user_id                 TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    stripe_customer_id      TEXT NOT NULL UNIQUE,
    stripe_subscription_id  TEXT UNIQUE,
    status                  TEXT NOT NULL
                            CHECK (status IN (
                                'incomplete', 'incomplete_expired', 'trialing', 'active',
                                'past_due', 'canceled', 'unpaid', 'paused'
                            )),
    current_period_end      TEXT,
    cancel_at_period_end    INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
    updated_at              TEXT NOT NULL
) STRICT;

-- Processed event IDs make Stripe webhook retries safe.
CREATE TABLE stripe_webhook_events (
    event_id        TEXT PRIMARY KEY,
    event_type      TEXT NOT NULL,
    processed_at    TEXT NOT NULL
) STRICT;
