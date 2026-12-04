-- Nullable GeoJSON LineString for route_options (route line returned in list responses).
-- Stored as text, not jsonb, because the backend binds it as a plain string parameter.
-- Existing rows keep NULL. Rollback drops the column and every stored route line.

BEGIN;

ALTER TABLE route_options ADD COLUMN geometry_json text;

COMMIT;

-- rollback:
-- BEGIN;
-- ALTER TABLE route_options DROP COLUMN IF EXISTS geometry_json;
-- COMMIT;
