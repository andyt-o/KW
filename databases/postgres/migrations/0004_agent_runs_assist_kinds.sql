-- agent_runs support for discover assists and key source (AI assist runs).
-- map_id becomes nullable because discover_assist runs have no map. kind and
-- key_source are added with defaults, so existing rows become map_assist runs on
-- WayTogether's key. The monthly allowance index sits beside the per-day index.
-- Rollback deletes every discover_assist run (map_id IS NULL), because the restored
-- NOT NULL on map_id cannot hold them. It also drops the kind and key_source values
-- of all remaining runs. The trigger agent_runs_account_only is unchanged and still applies.

BEGIN;

ALTER TABLE agent_runs ALTER COLUMN map_id DROP NOT NULL;

ALTER TABLE agent_runs
    ADD COLUMN kind text NOT NULL DEFAULT 'map_assist'
        CHECK (kind IN ('map_assist', 'discover_assist')),
    ADD COLUMN key_source text NOT NULL DEFAULT 'waytogether'
        CHECK (key_source IN ('waytogether', 'byok'));

ALTER TABLE agent_runs
    ADD CONSTRAINT agent_runs_map_required_for_map_assist
        CHECK (kind <> 'map_assist' OR map_id IS NOT NULL);

CREATE INDEX agent_runs_monthly_allowance_idx
    ON agent_runs (requested_by, key_source, started_at);

COMMIT;

-- rollback:
-- BEGIN;
-- DROP INDEX IF EXISTS agent_runs_monthly_allowance_idx;
-- ALTER TABLE agent_runs DROP CONSTRAINT IF EXISTS agent_runs_map_required_for_map_assist;
-- DELETE FROM agent_runs WHERE map_id IS NULL;
-- ALTER TABLE agent_runs ALTER COLUMN map_id SET NOT NULL;
-- ALTER TABLE agent_runs DROP COLUMN IF EXISTS key_source;
-- ALTER TABLE agent_runs DROP COLUMN IF EXISTS kind;
-- COMMIT;
