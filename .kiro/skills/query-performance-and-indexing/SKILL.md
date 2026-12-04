---
name: query-performance-and-indexing
description: Design indexes and tune queries for PostgreSQL, including PostGIS spatial indexes for place search and route lookups. Use when a query is slow, when adding an index, or when reviewing a new query pattern.
---

# Query Performance and Indexing

## Authority

- Queries live in `services/backend/src/db/` and are called through the `pg` pool with bound parameters.
- Spatial columns and PostGIS requirements are in `.kiro/specs/waytogether-trip-planner/requirements.md` section 6 and in `databases/postgres/README.md`.

## When to use

A query is slow, a new access pattern is added, or a migration adds an index.

## Steps

1. **Capture the query.** Get the exact SQL from `services/backend/src/db/` and the parameters it binds.
2. **Read the plan.** Run `EXPLAIN (ANALYZE, BUFFERS)` against a database with representative data.
3. **Choose the index type.**
   - B-tree for equality and range on scalar columns.
   - GiST on the PostGIS `geography` column for nearby-place and bounding-box queries.
   - GIN on `jsonb` when querying inside it.
4. **Order composite indexes** by equality columns first, then range columns.
5. **Add the index as a migration.** Use the `versioned-schema-migrations` skill. Create indexes concurrently on large tables and note it in the header.
6. **Compare.** Re-run the plan and record before and after timings in the migration header or hand-off.
7. **Avoid waste.** Do not add an index that no measured query uses. Check for duplicate or prefix-redundant indexes.

## Checks

- The plan shows the index used for the target query.
- Spatial queries use the GiST index, not a function on the column that defeats it.
- Parameters are bound (`$1`, `$2`), not concatenated into the SQL string.
- The query runs on PostgreSQL, not on the SQLite development path, when it depends on PostGIS (requirements 14.2).
