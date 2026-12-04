# databases/postgres

PostgreSQL schema for WayTogether. Owner agent: `database` (`.kiro/agents/database.md`).

- `migrations/`: numbered, append-only SQL files, `NNNN_short_description.sql`. Each file has a `-- rollback:` block.
- `seeds/`: development data only. Never production secrets or real user data.

Coordinates use PostGIS `geography(Point, 4326)`. Enable the extension in the first migration. Schema conventions: `.kiro/skills/versioned-schema-migrations/SKILL.md`.
