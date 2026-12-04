-- Full Wayfinder PostgreSQL 16 schema with PostGIS, applied by the CI postgres job; mirrors databases/sqlite/0001_initial.sql.

BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE users (
    id                  uuid PRIMARY KEY,
    username            text,
    username_changed_at timestamptz,
    email               text,
    email_verified_at   timestamptz,
    password_hash       text,
    display_name        text,
    profile_icon        text,
    profile_visibility  text NOT NULL DEFAULT 'public'
                        CHECK (profile_visibility IN ('public', 'private')),
    plan_tier           text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'paid')),
    converted_at        timestamptz,
    deletion_mode       text CHECK (deletion_mode IN ('keep', 'anonymise')),
    created_at          timestamptz NOT NULL,
    updated_at          timestamptz NOT NULL,
    deleted_at          timestamptz,
    CHECK (email IS NULL OR username IS NOT NULL)
);
CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username));
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

CREATE TABLE user_preferences (
    user_id                     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    theme                       text NOT NULL DEFAULT 'notebook'
                                CHECK (theme IN ('notebook', 'professional')),
    color_mode                  text NOT NULL DEFAULT 'light'
                                CHECK (color_mode IN ('light', 'dark', 'system')),
    accent_color                text NOT NULL DEFAULT 'preset-1'
                                CHECK (accent_color IN ('preset-1', 'preset-2', 'preset-3', 'preset-4', 'preset-5')),
    font_family                 text NOT NULL DEFAULT 'fraunces-inter'
                                CHECK (font_family IN ('fraunces-inter', 'system')),
    zoom                        double precision NOT NULL DEFAULT 1.0
                                CHECK (zoom IN (0.9, 1.0, 1.1, 1.25, 1.5)),
    text_size                   text NOT NULL DEFAULT 'default'
                                CHECK (text_size IN ('small', 'default', 'large')),
    density                     text NOT NULL DEFAULT 'comfortable'
                                CHECK (density IN ('comfortable', 'compact')),
    plan_format                 text NOT NULL DEFAULT 'paper'
                                CHECK (plan_format IN ('paper', 'canvas')),
    annotation_style            text NOT NULL DEFAULT 'sticky'
                                CHECK (annotation_style IN ('sticky', 'flat')),
    show_stickers               boolean NOT NULL DEFAULT true,
    default_annotation_color    text NOT NULL DEFAULT 'neutral'
                                CHECK (default_annotation_color IN (
                                    'neutral', 'pastel-yellow', 'pastel-blue',
                                    'pastel-green', 'pastel-pink', 'pastel-purple'
                                )),
    map_style                   text,
    map_mode                    text NOT NULL DEFAULT 'standard'
                                CHECK (map_mode IN ('standard', 'dataSaver')),
    respect_device_data_saver   boolean NOT NULL DEFAULT true,
    show_map_labels             boolean NOT NULL DEFAULT true,
    route_line_style            text NOT NULL DEFAULT 'solid'
                                CHECK (route_line_style IN ('solid', 'dashed')),
    reduced_motion              text NOT NULL DEFAULT 'system'
                                CHECK (reduced_motion IN ('on', 'off', 'system')),
    high_contrast               boolean NOT NULL DEFAULT false,
    focus_ring                  text NOT NULL DEFAULT 'default'
                                CHECK (focus_ring IN ('default', 'thick')),
    locale                      text NOT NULL DEFAULT 'system',
    timezone                    text,
    time_format                 text NOT NULL DEFAULT '24h'
                                CHECK (time_format IN ('12h', '24h')),
    date_format                 text NOT NULL DEFAULT 'day_first'
                                CHECK (date_format IN ('day_first', 'month_first')),
    units                       text NOT NULL DEFAULT 'metric' CHECK (units IN ('metric', 'imperial'))
);

CREATE TABLE notification_preferences (
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    channel       text NOT NULL CHECK (channel IN ('email', 'push', 'sms')),
    topic         text NOT NULL,
    enabled       boolean NOT NULL DEFAULT true,
    urgent        boolean NOT NULL DEFAULT false,
    PRIMARY KEY (user_id, channel, topic)
);

CREATE TABLE sessions (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash    text NOT NULL UNIQUE,
    created_at    timestamptz NOT NULL,
    expires_at    timestamptz NOT NULL,
    last_seen_at  timestamptz,
    revoked_at    timestamptz,
    user_agent    text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE maps (
    id                  uuid PRIMARY KEY,
    name                text NOT NULL,
    owner_user_id       uuid NOT NULL REFERENCES users (id),
    default_theme       text NOT NULL DEFAULT 'notebook'
                        CHECK (default_theme IN ('notebook', 'professional')),
    storage_bytes_used  bigint NOT NULL DEFAULT 0 CHECK (storage_bytes_used >= 0),
    chat_window_days    integer CHECK (chat_window_days IS NULL OR chat_window_days > 0),
    chat_message_count  integer CHECK (chat_message_count IS NULL OR chat_message_count > 0),
    visibility          text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
    showcased_at        timestamptz,
    created_at          timestamptz NOT NULL,
    deleted_at          timestamptz
);
CREATE INDEX maps_owner_idx ON maps (owner_user_id);

CREATE TABLE map_roles (
    id                   uuid PRIMARY KEY,
    map_id               uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    name                 text NOT NULL,
    can_view             boolean NOT NULL DEFAULT true,
    can_propose          boolean NOT NULL DEFAULT false,
    can_edit_plan        boolean NOT NULL DEFAULT false,
    can_edit_stops       boolean NOT NULL DEFAULT false,
    can_edit_routes      boolean NOT NULL DEFAULT false,
    can_edit_media       boolean NOT NULL DEFAULT false,
    can_chat             boolean NOT NULL DEFAULT false,
    can_accept_proposals boolean NOT NULL DEFAULT false,
    can_moderate         boolean NOT NULL DEFAULT false,
    can_remove_members   boolean NOT NULL DEFAULT false,
    can_invite           boolean NOT NULL DEFAULT false,
    can_view_audit_log   boolean NOT NULL DEFAULT false,
    default_slot         text CHECK (default_slot IN ('owner', 'editor', 'proposer', 'viewer')),
    UNIQUE (map_id, name),
    UNIQUE (id, map_id)
);
CREATE UNIQUE INDEX map_roles_default_slot_uidx
    ON map_roles (map_id, default_slot) WHERE default_slot IS NOT NULL;

CREATE TABLE map_members (
    map_id              uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    user_id             uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    map_role_id         uuid NOT NULL,
    guest_name          text,
    guest_password_hash text,
    joined_at           timestamptz NOT NULL,
    last_accessed_at    timestamptz,
    removed_at          timestamptz,
    PRIMARY KEY (map_id, user_id),
    UNIQUE (map_id, guest_name),
    CHECK (guest_password_hash IS NULL OR guest_name IS NOT NULL),
    FOREIGN KEY (map_role_id, map_id) REFERENCES map_roles (id, map_id)
);
CREATE INDEX map_members_user_access_idx ON map_members (user_id, last_accessed_at);
CREATE INDEX map_members_role_idx ON map_members (map_role_id, map_id);

CREATE TABLE map_access_tokens (
    id            uuid PRIMARY KEY,
    map_id        uuid NOT NULL,
    user_id       uuid NOT NULL,
    token_hash    text NOT NULL UNIQUE,
    created_at    timestamptz NOT NULL,
    expires_at    timestamptz NOT NULL,
    revoked_at    timestamptz,
    FOREIGN KEY (map_id, user_id) REFERENCES map_members (map_id, user_id) ON DELETE CASCADE
);
CREATE INDEX map_access_tokens_member_idx ON map_access_tokens (map_id, user_id);

CREATE TABLE invitations (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    kind            text NOT NULL CHECK (kind IN ('single_use', 'open', 'view_only')),
    map_role_id     uuid NOT NULL,
    token_hash      text NOT NULL UNIQUE,
    created_at      timestamptz NOT NULL,
    expires_at      timestamptz NOT NULL,
    revoked_at      timestamptz,
    used_count      integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    UNIQUE (id, map_id),
    FOREIGN KEY (map_role_id, map_id) REFERENCES map_roles (id, map_id)
);
CREATE INDEX invitations_map_idx ON invitations (map_id);
CREATE INDEX invitations_role_idx ON invitations (map_role_id, map_id);

CREATE TABLE share_links (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    label           text CHECK (label IS NULL OR char_length(label) <= 80),
    token_hash      text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL,
    expires_at      timestamptz NOT NULL,
    revoked_at      timestamptz,
    CHECK (expires_at > created_at)
);
CREATE INDEX share_links_map_idx ON share_links (map_id);

CREATE TABLE join_requests (
    id              uuid PRIMARY KEY,
    invitation_id   uuid NOT NULL REFERENCES invitations (id) ON DELETE CASCADE,
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
    created_at      timestamptz NOT NULL,
    decided_at      timestamptz
);
CREATE INDEX join_requests_invitation_idx ON join_requests (invitation_id, status);
CREATE INDEX join_requests_user_idx ON join_requests (user_id);
CREATE UNIQUE INDEX join_requests_one_pending_idx
    ON join_requests (invitation_id, user_id) WHERE status = 'pending';

CREATE TABLE ownership_offers (
    id                  uuid PRIMARY KEY,
    map_id              uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    recipient_user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    position            integer NOT NULL CHECK (position >= 1),
    status              text NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'deleted')),
    offered_at          timestamptz NOT NULL,
    expires_at          timestamptz NOT NULL,
    decided_at          timestamptz,
    UNIQUE (map_id, position)
);
CREATE INDEX ownership_offers_inbox_idx ON ownership_offers (recipient_user_id, status);
CREATE UNIQUE INDEX ownership_offers_one_accepted_idx
    ON ownership_offers (map_id) WHERE status = 'accepted';

CREATE TABLE document_updates (
    map_id      uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    seq         bigint NOT NULL,
    update_data bytea NOT NULL,
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (map_id, seq)
);

CREATE TABLE document_snapshots (
    map_id      uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    seq         bigint NOT NULL,
    state       bytea NOT NULL,
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (map_id, seq)
);

CREATE TABLE pins (
    id                      uuid PRIMARY KEY,
    map_id                  uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    location                geography(Point, 4326) NOT NULL,
    lamport                 bigint NOT NULL DEFAULT 0 CHECK (lamport >= 0),
    last_writer_client_id   bigint,
    payload                 jsonb NOT NULL DEFAULT '{}',
    created_at              timestamptz NOT NULL,
    updated_at              timestamptz NOT NULL
);
CREATE INDEX pins_map_idx ON pins (map_id);
CREATE INDEX pins_location_gist ON pins USING gist (location);

CREATE TABLE places (
    id                  uuid PRIMARY KEY,
    provider            text NOT NULL,
    provider_place_id   text NOT NULL,
    name                text NOT NULL,
    address             jsonb NOT NULL DEFAULT '{}',
    location            geography(Point, 4326) NOT NULL,
    fetched_at          timestamptz NOT NULL,
    UNIQUE (provider, provider_place_id)
);
CREATE INDEX places_location_gist ON places USING gist (location);

CREATE TABLE stops (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    place_id        uuid REFERENCES places (id) ON DELETE SET NULL,
    label           text,
    scheduled_at    timestamptz,
    timezone        text,
    section         text,
    created_at      timestamptz NOT NULL,
    UNIQUE (id, map_id)
);
CREATE INDEX stops_map_idx ON stops (map_id);
CREATE INDEX stops_place_idx ON stops (place_id);

CREATE TABLE route_options (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    from_stop_id    uuid NOT NULL,
    to_stop_id      uuid NOT NULL,
    mode            text NOT NULL CHECK (mode IN ('walk', 'vehicle', 'bus', 'train', 'plane')),
    duration_s      integer CHECK (duration_s >= 0),
    distance_m      integer CHECK (distance_m >= 0),
    provider        text NOT NULL,
    fetched_at      timestamptz NOT NULL,
    is_preferred    boolean NOT NULL DEFAULT false,
    geometry_json   text,
    CHECK (from_stop_id <> to_stop_id),
    FOREIGN KEY (from_stop_id, map_id) REFERENCES stops (id, map_id) ON DELETE CASCADE,
    FOREIGN KEY (to_stop_id, map_id) REFERENCES stops (id, map_id) ON DELETE CASCADE
);
CREATE INDEX route_options_from_idx ON route_options (from_stop_id, map_id);
CREATE INDEX route_options_to_idx ON route_options (to_stop_id, map_id);
CREATE INDEX route_options_map_idx ON route_options (map_id);

CREATE TABLE uploads (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    storage_key     text NOT NULL UNIQUE,
    width           integer NOT NULL CHECK (width >= 1),
    height          integer NOT NULL CHECK (height >= 1),
    bytes           bigint NOT NULL CHECK (bytes >= 0),
    created_at      timestamptz NOT NULL,
    trashed_at      timestamptz
);
CREATE INDEX uploads_map_idx ON uploads (map_id);

CREATE TABLE chat_messages (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    sender_user_id  uuid REFERENCES users (id) ON DELETE SET NULL,
    body            text NOT NULL,
    pinned          boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL,
    bytes           integer NOT NULL DEFAULT 0 CHECK (bytes >= 0)
);
CREATE INDEX chat_messages_map_idx ON chat_messages (map_id, created_at);
CREATE INDEX chat_messages_sender_idx ON chat_messages (sender_user_id);

CREATE TABLE proposals (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    proposed_by     uuid REFERENCES users (id) ON DELETE SET NULL,
    status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')),
    created_at      timestamptz NOT NULL,
    decided_at      timestamptz,
    decided_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    expires_at      timestamptz NOT NULL
);
CREATE INDEX proposals_map_status_idx ON proposals (map_id, status);
CREATE INDEX proposals_proposed_by_idx ON proposals (proposed_by);
CREATE INDEX proposals_decided_by_idx ON proposals (decided_by);

CREATE TABLE proposal_updates (
    proposal_id         uuid NOT NULL REFERENCES proposals (id) ON DELETE CASCADE,
    seq                 integer NOT NULL,
    update_data         bytea NOT NULL,
    target_element_id   text,
    PRIMARY KEY (proposal_id, seq)
);

CREATE TABLE polls (
    id              uuid PRIMARY KEY,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    question        text NOT NULL,
    visibility      text NOT NULL DEFAULT 'members' CHECK (visibility IN ('members', 'public')),
    created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL,
    closes_at       timestamptz,
    UNIQUE (id, map_id)
);
CREATE INDEX polls_map_idx ON polls (map_id);
CREATE INDEX polls_created_by_idx ON polls (created_by);

CREATE TABLE poll_options (
    id           uuid PRIMARY KEY,
    poll_id      uuid NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
    label        text NOT NULL,
    allow_guests boolean NOT NULL DEFAULT false,
    UNIQUE (id, poll_id)
);
CREATE INDEX poll_options_poll_idx ON poll_options (poll_id);

CREATE TABLE poll_option_roles (
    option_id       uuid NOT NULL,
    poll_id         uuid NOT NULL,
    map_id          uuid NOT NULL,
    map_role_id     uuid NOT NULL,
    PRIMARY KEY (option_id, map_role_id),
    FOREIGN KEY (option_id, poll_id) REFERENCES poll_options (id, poll_id) ON DELETE CASCADE,
    FOREIGN KEY (poll_id, map_id) REFERENCES polls (id, map_id) ON DELETE CASCADE,
    FOREIGN KEY (map_role_id, map_id) REFERENCES map_roles (id, map_id) ON DELETE CASCADE
);
CREATE INDEX poll_option_roles_role_idx ON poll_option_roles (map_role_id, map_id);
CREATE INDEX poll_option_roles_poll_idx ON poll_option_roles (poll_id, map_id);

CREATE TABLE votes (
    poll_id     uuid NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
    option_id   uuid NOT NULL,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (poll_id, user_id),
    FOREIGN KEY (option_id, poll_id) REFERENCES poll_options (id, poll_id) ON DELETE CASCADE
);
CREATE INDEX votes_option_idx ON votes (option_id, poll_id);
CREATE INDEX votes_user_idx ON votes (user_id);

CREATE TABLE tiebreaks (
    id                  uuid PRIMARY KEY,
    poll_id             uuid NOT NULL REFERENCES polls (id) ON DELETE CASCADE,
    method              text NOT NULL,
    seed_commitment     text NOT NULL,
    seed_revealed       text,
    result              text,
    created_at          timestamptz NOT NULL
);
CREATE INDEX tiebreaks_poll_idx ON tiebreaks (poll_id);

CREATE TABLE ratings (
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    place_id    uuid NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    score       smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (user_id, place_id)
);
CREATE INDEX ratings_place_idx ON ratings (place_id);

CREATE TABLE reviews (
    id                  uuid PRIMARY KEY,
    user_id             uuid REFERENCES users (id) ON DELETE SET NULL,
    place_id            uuid NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    body                text NOT NULL,
    visibility          text NOT NULL DEFAULT 'trip'
                        CHECK (visibility IN ('trip', 'public')),
    moderation_state    text NOT NULL DEFAULT 'visible'
                        CHECK (moderation_state IN ('visible', 'hidden_from_front_page', 'removed')),
    created_at          timestamptz NOT NULL
);
CREATE INDEX reviews_place_visible_idx ON reviews (place_id, visibility, moderation_state);
CREATE INDEX reviews_user_idx ON reviews (user_id);

CREATE TABLE external_review_sources (
    id          uuid PRIMARY KEY,
    place_id    uuid NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    source      text NOT NULL,
    url         text NOT NULL,
    licence     text NOT NULL,
    fetched_at  timestamptz NOT NULL
);
CREATE INDEX external_review_sources_place_idx ON external_review_sources (place_id);

CREATE TABLE promotions (
    id              uuid PRIMARY KEY,
    place_id        uuid NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    title           text NOT NULL,
    url             text,
    valid_from      timestamptz,
    valid_to        timestamptz,
    source_type     text NOT NULL CHECK (source_type IN ('external_api', 'user_feed', 'llm_search')),
    source_ref      text
);
CREATE INDEX promotions_place_idx ON promotions (place_id);

CREATE TABLE map_comments (
    id                  uuid PRIMARY KEY,
    map_id              uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    user_id             uuid REFERENCES users (id) ON DELETE SET NULL,
    body                text NOT NULL,
    moderation_state    text NOT NULL DEFAULT 'visible'
                        CHECK (moderation_state IN ('visible', 'hidden')),
    created_at          timestamptz NOT NULL
);
CREATE INDEX map_comments_map_idx ON map_comments (map_id, created_at);
CREATE INDEX map_comments_user_idx ON map_comments (user_id);

CREATE TABLE access_requests (
    id                      uuid PRIMARY KEY,
    map_id                  uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    user_id                 uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    requested_map_role_id   uuid NOT NULL,
    status                  text NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'approved', 'declined', 'withdrawn', 'expired')),
    created_at              timestamptz NOT NULL,
    expires_at              timestamptz NOT NULL,
    decided_at              timestamptz,
    decided_by              uuid REFERENCES users (id) ON DELETE SET NULL,
    FOREIGN KEY (requested_map_role_id, map_id) REFERENCES map_roles (id, map_id) ON DELETE CASCADE
);
CREATE INDEX access_requests_map_status_idx ON access_requests (map_id, status);
CREATE INDEX access_requests_user_idx ON access_requests (user_id);
CREATE INDEX access_requests_role_idx ON access_requests (requested_map_role_id, map_id);
CREATE INDEX access_requests_decided_by_idx ON access_requests (decided_by);
CREATE UNIQUE INDEX access_requests_one_pending_idx
    ON access_requests (map_id, user_id) WHERE status = 'pending';

CREATE TABLE trash_items (
    id          uuid PRIMARY KEY,
    map_id      uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    item_type   text NOT NULL,
    item_ref    text NOT NULL,
    payload     bytea,
    size_bytes  bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    trashed_at  timestamptz NOT NULL,
    purge_at    timestamptz NOT NULL
);
CREATE INDEX trash_items_purge_idx ON trash_items (purge_at);
CREATE INDEX trash_items_map_idx ON trash_items (map_id);

CREATE TABLE revisions (
    id          uuid PRIMARY KEY,
    map_id      uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    element_id  text NOT NULL,
    version     integer NOT NULL CHECK (version >= 1),
    payload     bytea NOT NULL,
    created_at  timestamptz NOT NULL,
    UNIQUE (map_id, element_id, version)
);

CREATE TABLE archive_items (
    id          uuid PRIMARY KEY,
    map_id      uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    item_type   text NOT NULL,
    item_ref    text NOT NULL,
    size_bytes  bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    archived_at timestamptz NOT NULL
);
CREATE INDEX archive_items_map_idx ON archive_items (map_id);

CREATE TABLE audit_log (
    id              uuid PRIMARY KEY,
    map_id          uuid REFERENCES maps (id) ON DELETE CASCADE,
    actor_user_id   uuid REFERENCES users (id) ON DELETE SET NULL,
    actor_label     text,
    action          text NOT NULL,
    target_type     text,
    target_id       text,
    detail          jsonb NOT NULL DEFAULT '{}',
    created_at      timestamptz NOT NULL
);
CREATE INDEX audit_log_map_idx ON audit_log (map_id, created_at);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_user_id);

CREATE TABLE email_outbox (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject     text NOT NULL,
    body        text NOT NULL,
    urgent      boolean NOT NULL DEFAULT false,
    status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending')),
    attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    created_at  timestamptz NOT NULL
);
CREATE INDEX email_outbox_queue_idx ON email_outbox (status, created_at);
CREATE INDEX email_outbox_user_idx ON email_outbox (user_id);

CREATE TABLE push_subscriptions (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint    text NOT NULL UNIQUE,
    keys        jsonb NOT NULL,
    created_at  timestamptz NOT NULL
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

CREATE TABLE unsubscribe_tokens (
    token_hash  text PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL,
    used_at     timestamptz
);
CREATE INDEX unsubscribe_tokens_user_idx ON unsubscribe_tokens (user_id);

CREATE TABLE api_clients (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    name        text NOT NULL,
    created_at  timestamptz NOT NULL,
    UNIQUE (id, user_id)
);

CREATE FUNCTION api_clients_account_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND email IS NOT NULL) THEN
        RAISE EXCEPTION 'agents are available to account users only'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER api_clients_account_only
BEFORE INSERT ON api_clients
FOR EACH ROW EXECUTE FUNCTION api_clients_account_only();

CREATE TABLE agent_quotas (
    plan_tier                           text PRIMARY KEY CHECK (plan_tier IN ('free', 'paid')),
    runs_per_day                        integer NOT NULL CHECK (runs_per_day >= 0),
    max_chat_bytes                      bigint NOT NULL CHECK (max_chat_bytes > 0),
    max_map_bytes                       bigint NOT NULL CHECK (max_map_bytes > 0),
    monthly_model_allowance_micro_usd   bigint NOT NULL CHECK (monthly_model_allowance_micro_usd >= 0)
);

INSERT INTO agent_quotas (plan_tier, runs_per_day, max_chat_bytes, max_map_bytes, monthly_model_allowance_micro_usd)
VALUES
    ('free', 50, 204800, 52428800, 0),
    ('paid', 50, 1048576, 262144000, 1000000);

CREATE TABLE agent_grants (
    id              uuid PRIMARY KEY,
    user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    map_id          uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    api_client_id   uuid NOT NULL,
    role            text NOT NULL CHECK (role IN ('viewer', 'editor')),
    granted_at      timestamptz NOT NULL,
    revoked_at      timestamptz,
    FOREIGN KEY (api_client_id, user_id) REFERENCES api_clients (id, user_id) ON DELETE CASCADE
);
CREATE INDEX agent_grants_user_idx ON agent_grants (user_id);
CREATE INDEX agent_grants_map_idx ON agent_grants (map_id);
CREATE INDEX agent_grants_client_idx ON agent_grants (api_client_id, user_id);
CREATE UNIQUE INDEX agent_grants_one_active_idx
    ON agent_grants (user_id, map_id, api_client_id) WHERE revoked_at IS NULL;

CREATE TABLE agent_runs (
    id                  uuid PRIMARY KEY,
    map_id              uuid REFERENCES maps (id) ON DELETE CASCADE,
    api_client_id       uuid REFERENCES api_clients (id) ON DELETE SET NULL,
    requested_by        uuid REFERENCES users (id) ON DELETE SET NULL,
    status              text NOT NULL
                        CHECK (status IN ('running', 'succeeded', 'failed', 'cancelled')),
    model               text NOT NULL,
    prompt_tokens       integer NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens   integer NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    tool_calls          integer NOT NULL DEFAULT 0 CHECK (tool_calls >= 0),
    search_calls        integer NOT NULL DEFAULT 0 CHECK (search_calls >= 0),
    cost_micro_usd      bigint NOT NULL DEFAULT 0 CHECK (cost_micro_usd >= 0),
    error_code          text,
    started_at          timestamptz NOT NULL,
    finished_at         timestamptz,
    kind                text NOT NULL DEFAULT 'map_assist'
                        CHECK (kind IN ('map_assist', 'discover_assist')),
    key_source          text NOT NULL DEFAULT 'wayfinder'
                        CHECK (key_source IN ('wayfinder', 'byok')),
    CONSTRAINT agent_runs_map_required_for_map_assist
        CHECK (kind <> 'map_assist' OR map_id IS NOT NULL)
);
CREATE INDEX agent_runs_map_idx ON agent_runs (map_id, started_at);
CREATE INDEX agent_runs_requester_idx ON agent_runs (requested_by, started_at);
CREATE INDEX agent_runs_client_idx ON agent_runs (api_client_id);
CREATE INDEX agent_runs_monthly_allowance_idx ON agent_runs (requested_by, key_source, started_at);

CREATE FUNCTION agent_runs_account_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.requested_by IS NULL
       OR NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.requested_by AND email IS NOT NULL) THEN
        RAISE EXCEPTION 'agent runs require an account user'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER agent_runs_account_only
BEFORE INSERT ON agent_runs
FOR EACH ROW EXECUTE FUNCTION agent_runs_account_only();

CREATE TABLE agent_chats (
    id          uuid PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    map_id      uuid NOT NULL REFERENCES maps (id) ON DELETE CASCADE,
    title       text,
    created_at  timestamptz NOT NULL,
    updated_at  timestamptz NOT NULL
);
CREATE INDEX agent_chats_user_idx ON agent_chats (user_id, updated_at);
CREATE INDEX agent_chats_map_idx ON agent_chats (map_id);

CREATE TABLE agent_chat_turns (
    chat_id     uuid NOT NULL REFERENCES agent_chats (id) ON DELETE CASCADE,
    seq         integer NOT NULL CHECK (seq >= 1),
    role        text NOT NULL CHECK (role IN ('user', 'assistant')),
    body        text NOT NULL,
    body_bytes  integer NOT NULL CHECK (body_bytes >= 0),
    created_at  timestamptz NOT NULL,
    PRIMARY KEY (chat_id, seq)
);
CREATE INDEX agent_chat_turns_created_idx ON agent_chat_turns (created_at);

CREATE TABLE billing_subscriptions (
    user_id                 uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    stripe_customer_id      text NOT NULL UNIQUE,
    stripe_subscription_id  text UNIQUE,
    status                  text NOT NULL CHECK (status IN (
                                'incomplete', 'incomplete_expired', 'trialing', 'active',
                                'past_due', 'canceled', 'unpaid', 'paused'
                            )),
    current_period_end      timestamptz,
    cancel_at_period_end    boolean NOT NULL DEFAULT false,
    updated_at              timestamptz NOT NULL
);

CREATE TABLE stripe_webhook_events (
    event_id        text PRIMARY KEY,
    event_type      text NOT NULL,
    processed_at    timestamptz NOT NULL
);

COMMIT;
