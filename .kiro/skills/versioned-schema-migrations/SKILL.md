---
name: versioned-schema-migrations
description: Write append-only, numbered SQL migrations for PostgreSQL under databases/postgres. Use when adding or changing tables, columns, constraints, or indexes.
---

# Versioned Schema Migrations

## Authority

- Schema rules: `databases/postgres/README.md`.
- Data the product collects: `.kiro/specs/waytogether-trip-planner/requirements.md` section 12.
- Spatial type: PostGIS `geography(Point, 4326)`, enabled in the first migration only.

## When to use

Any change to the schema in `databases/postgres/migrations/`.

## Steps

1. **Check the current head.** List `databases/postgres/migrations/` and find the highest number. Use the next number.
2. **Name the file.** `NNNN_short_description.sql`, for example `0007_add_saved_places.sql`.
3. **Write the forward change.** Use PostgreSQL native types: `uuid`, `timestamptz`, `jsonb`, and PostGIS `geography(Point, 4326)` for coordinates. Enable PostGIS in the first migration only.
4. **Write the rollback.** Put a `-- rollback:` block at the bottom of the file with the reverse statements. If a rollback would lose data, say so in the header.
5. **Keep it transactional.** Wrap DDL in a transaction. Note in the header any statement that cannot run inside one, such as `CREATE INDEX CONCURRENTLY`.
6. **Keep the SQLite path working.** Development and unit tests run on SQLite (requirements 14.1). Keep database-agnostic parts portable and keep PostGIS-only objects in migrations that production applies.
7. **Check.** Apply the migration to an empty local database, roll it back, then apply it again. Record the result in the hand-off.

## Checks

- No existing migration file was edited.
- Every migration has a tested rollback or a documented reason it cannot have one.
- Coordinate columns use `geography(Point, 4326)` with a GiST index.
- No seed file contains production secrets or real user data.
