# databases/postgres

PostgreSQL schema for Wayfinder, PostgreSQL 16 with PostGIS (production on Neon). Owner agent: `database` (`.kiro/agents/database.md`).

## Files

- `migrations/0001_initial.sql`: the full schema. It creates the PostGIS extension and every table, index, constraint, and trigger.
- `seeds/dev_share_links.sql`: development data only (one owner, one map, and active, expired, and revoked share links). Apply it to a fresh schema after the migration. It holds token hashes only, never production secrets or real user data.

## Before the first production deploy

Requirements 24.27.1 and 24.27.2 apply.

- Edit `migrations/0001_initial.sql` in place. Overwrite the old definition; do not add a file.
- Do not add a `-- rollback:` block or a new numbered file.
- Make the same change in `databases/sqlite/0001_initial.sql` when SQLite has the table (requirements 14.1 and 14.2).
- Check that the file applies cleanly to an empty PostgreSQL 16 database with PostGIS, for example with `psql -v ON_ERROR_STOP=1 -f`.

## After the first production deploy

Requirements 24.27.3 applies. The first deploy on Neon starts the migration rule.

- Never edit a merged file in `migrations/`.
- Add `NNNN_short_description.sql`, numbered after the highest file in the folder.
- Document the rollback in a `-- rollback:` block at the bottom of the file. If the rollback loses data, say so in the file header.
- Wrap DDL in `BEGIN` and `COMMIT`. Note in the header any statement that cannot run in a transaction, such as `CREATE INDEX CONCURRENTLY`.
- Test the change by applying it to an empty database, rolling it back, and applying it again.
- The architect chooses the migration runner. The CI postgres job applies `migrations/*.sql` in name order until then.

## Conventions

- Store coordinates as PostGIS `geography(Point, 4326)` with a GiST index.
- Write parameterized SQL only. Never build SQL by string concatenation.
- Keep PostGIS-only objects out of paths that must run on SQLite. SQLite is used for development and unit tests (requirements 14.1 and 14.2).
- Schema conventions: `.kiro/skills/versioned-schema-migrations/SKILL.md`.
