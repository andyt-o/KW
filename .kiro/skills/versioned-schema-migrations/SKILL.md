---
name: versioned-schema-migrations
description: Change the PostgreSQL schema under databases/postgres. Before the first production deploy, edit the schema files in place. After it, write append-only, numbered SQL migrations. Use when adding or changing tables, columns, constraints, or indexes.
---

# Versioned Schema Migrations

## Authority

- Schema rules: `databases/postgres/README.md` and requirements 24.27 (schema changes before the first production deploy) and 14.4.
- Data the product collects: `.kiro/specs/wayfinder-trip-planner/requirements.md` section 12.
- Spatial type: PostGIS `geography(Point, 4326)`, enabled in the first schema file only.

## When to use

Any change to the schema in `databases/postgres/migrations/`.

## Before the first production deploy

There is no production database yet, so the schema files are the source of truth.

1. **Find the owning file.** Edit the schema file that defines the table, or the consolidated file if one exists.
2. **Edit in place.** No new numbered file and no rollback block are needed (24.27.2).
3. **Keep the SQLite path in step.** Make the same change in `databases/sqlite/0001_initial.sql` (requirements 14.1).
4. **Check.** Apply the full schema to an empty local PostgreSQL database and confirm it runs. Record the result in the hand-off.

## After the first production deploy

1. **Check the current head.** List `databases/postgres/migrations/` and find the highest number. Use the next number.
2. **Name the file.** `NNNN_short_description.sql`, for example `0007_add_saved_places.sql`.
3. **Write the forward change.** Use PostgreSQL native types: `uuid`, `timestamptz`, `jsonb`, and PostGIS `geography(Point, 4326)` for coordinates.
4. **Write the rollback.** Put a `-- rollback:` block at the bottom of the file with the reverse statements. If a rollback would lose data, say so in the header.
5. **Keep it transactional.** Wrap DDL in a transaction. Note in the header any statement that cannot run inside one, such as `CREATE INDEX CONCURRENTLY`.
6. **Keep the SQLite path working.** Development and unit tests run on SQLite (requirements 14.1). Keep database-agnostic parts portable and keep PostGIS-only objects in migrations that production applies.
7. **Check.** Apply the migration to an empty local database, roll it back, then apply it again. Record the result in the hand-off.

## Checks

- Before the first production deploy: the schema files apply cleanly to an empty database, and SQLite matches.
- After the first production deploy: no merged migration file was edited, and each migration has a tested rollback or a documented reason it cannot have one.
- Coordinate columns use `geography(Point, 4326)` with a GiST index.
- No seed file contains production secrets or real user data.
