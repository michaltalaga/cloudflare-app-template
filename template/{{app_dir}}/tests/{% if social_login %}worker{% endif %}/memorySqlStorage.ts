import { DatabaseSync } from "node:sqlite";
import type { SqlStorage } from "kysely-durable-objects";

/** A Durable Object's SQL storage, played by Node's own SQLite in memory: the part the dialect uses. */
export function memorySqlStorage(): SqlStorage {
  const database = new DatabaseSync(":memory:");
  const exec = (query: string, ...params: unknown[]) => {
    const rows = database.prepare(query).all(...(params as never[])) as Record<string, unknown>[];
    return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
  };
  return { exec } as unknown as SqlStorage;
}
