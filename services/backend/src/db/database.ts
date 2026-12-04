// Dialect-neutral database port used by every service, with SQLite and PostgreSQL adapters beside it.
export type SqlParam = string | number | boolean | null | Uint8Array;

export interface Database {
  readonly dialect: "sqlite" | "postgres";
  all<T extends object>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  one<T extends object>(sql: string, params?: readonly SqlParam[]): Promise<T | undefined>;
  run(sql: string, params?: readonly SqlParam[]): Promise<number>;
  transaction<T>(work: (tx: Database) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const DATABASE = "DATABASE";

export function isUniqueViolation(error: unknown): boolean {
  if (error instanceof Error && "code" in error && error.code === "23505") {
    return true;
  }
  return error instanceof Error && error.message.includes("UNIQUE constraint failed");
}
