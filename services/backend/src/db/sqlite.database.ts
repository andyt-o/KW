// SQLite adapter on node:sqlite. Rewrites $N placeholders and serialises transactions behind one lock.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { StatementSync, SQLInputValue } from "node:sqlite";
import { DatabaseSync } from "node:sqlite";
import type { Database, SqlParam } from "./database";

const SCHEMA_PATH = resolve(__dirname, "../../../../databases/sqlite/0001_initial.sql");

class Lock {
  private tail: Promise<void> = Promise.resolve();

  run<T>(task: () => T | Promise<T>): Promise<T> {
    const next = this.tail.then(() => task());
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}

interface Core {
  readonly db: DatabaseSync;
  readonly statements: Map<string, StatementSync>;
  readonly lock: Lock;
}

export class SqliteDatabase implements Database {
  readonly dialect = "sqlite" as const;

  private constructor(
    private readonly core: Core,
    private readonly scoped: boolean,
  ) {}

  static open(path: string): SqliteDatabase {
    if (path !== ":memory:") {
      mkdirSync(dirname(resolve(path)), { recursive: true });
    }
    const db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys = ON");
    const core: Core = { db, statements: new Map(), lock: new Lock() };
    if (!tableExists(db, "users")) {
      db.exec(readFileSync(SCHEMA_PATH, "utf8"));
    }
    return new SqliteDatabase(core, false);
  }

  all<T extends object>(sql: string, params: readonly SqlParam[] = []): Promise<T[]> {
    return this.locked(() => this.statement(sql).all(...bind(params)) as unknown as T[]);
  }

  async one<T extends object>(sql: string, params: readonly SqlParam[] = []): Promise<T | undefined> {
    const rows = await this.all<T>(sql, params);
    return rows[0];
  }

  run(sql: string, params: readonly SqlParam[] = []): Promise<number> {
    return this.locked(() => Number(this.statement(sql).run(...bind(params)).changes));
  }

  async transaction<T>(work: (tx: Database) => Promise<T>): Promise<T> {
    if (this.scoped) {
      return work(this);
    }
    return this.core.lock.run(async () => {
      const tx = new SqliteDatabase(this.core, true);
      this.core.db.exec("BEGIN IMMEDIATE");
      try {
        const result = await work(tx);
        this.core.db.exec("COMMIT");
        return result;
      } catch (error) {
        this.core.db.exec("ROLLBACK");
        throw error;
      }
    });
  }

  close(): Promise<void> {
    return Promise.resolve().then(() => {
      this.core.db.close();
    });
  }

  private locked<T>(task: () => T): Promise<T> {
    if (this.scoped) {
      return Promise.resolve().then(task);
    }
    return this.core.lock.run(task);
  }

  private statement(sql: string): StatementSync {
    const cached = this.core.statements.get(sql);
    if (cached) {
      return cached;
    }
    const prepared = this.core.db.prepare(sql.replace(/\$(\d+)/g, "?$1"));
    this.core.statements.set(sql, prepared);
    return prepared;
  }
}

function bind(params: readonly SqlParam[]): SQLInputValue[] {
  return params.map((value): SQLInputValue => {
    if (typeof value === "boolean") {
      return value ? 1 : 0;
    }
    if (value === null) {
      return null;
    }
    return value;
  });
}

function tableExists(db: DatabaseSync, name: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name);
  return row !== undefined;
}
