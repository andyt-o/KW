-- Default-role slot on map_roles (requirements 24.22.4, 24.24.6) and removal of the 1024 by 1024 upload limit (24.24.8).
-- Rollback drops the slot column and its index, and restores the 1024 by 1024 upload checks. The restore fails if any upload is larger than 1024 in either dimension.

BEGIN;

ALTER TABLE map_roles
    ADD COLUMN default_slot text CHECK (default_slot IN ('owner', 'editor', 'proposer', 'viewer'));

CREATE UNIQUE INDEX map_roles_default_slot_uidx
    ON map_roles (map_id, default_slot)
    WHERE default_slot IS NOT NULL;

-- Constraint names are the PostgreSQL defaults for unnamed column CHECKs in 0001_initial.sql.
ALTER TABLE uploads DROP CONSTRAINT uploads_width_check;
ALTER TABLE uploads DROP CONSTRAINT uploads_height_check;
ALTER TABLE uploads ADD CONSTRAINT uploads_width_check CHECK (width >= 1);
ALTER TABLE uploads ADD CONSTRAINT uploads_height_check CHECK (height >= 1);

COMMIT;

-- rollback:
-- BEGIN;
-- ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_width_check;
-- ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_height_check;
-- ALTER TABLE uploads ADD CONSTRAINT uploads_width_check CHECK (width BETWEEN 1 AND 1024);
-- ALTER TABLE uploads ADD CONSTRAINT uploads_height_check CHECK (height BETWEEN 1 AND 1024);
-- DROP INDEX IF EXISTS map_roles_default_slot_uidx;
-- ALTER TABLE map_roles DROP COLUMN IF EXISTS default_slot;
-- COMMIT;
