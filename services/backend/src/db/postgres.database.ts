// PostgreSQL adapter on the pg pool. Normalises timestamps to ISO strings and runs transactions on one client.
import type { PoolClient } from "pg";
import { Pool } from "pg";
import type { Database, SqlParam } from "./database";

type Runner = (text: string, values: SqlParam[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;

export class PostgresDatabase implements Database {
  readonly dialect = "postgres" as const;

  constructor(
    private readonly pool: Pool,
    private readonly runner: Runner = (text, values) => pool.query(text, values),
  ) {}

  static create(connectionString: string): PostgresDatabase {
    return new PostgresDatabase(new Pool({ connectionString }));
  }

  async all<T extends object>(sql: string, params: readonly SqlParam[] = []): Promise<T[]> {
    const result = await this.runner(sql, [...params]);
    return result.rows.map((row) => normalizeRow(row) as T);
  }

  async one<T extends object>(sql: string, params: readonly SqlParam[] = []): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  async run(sql: string, params: readonly SqlParam[] = []): Promise<number> {
    const result = await this.runner(sql, [...params]);
    return result.rowCount ?? 0;
  }

  async transaction<T>(work: (tx: Database) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tx = new PostgresDatabase(this.pool, (text, values) => client.query(text, values));
      const result = await work(tx);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

function normalizeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out;
}
