import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import { getMigrations } from "better-auth/db/migration";
import { Kysely, sql } from "kysely";
import { DurableObjectSqliteDialect, type SqlStorage } from "kysely-durable-objects";
import { authOptions } from "../../worker/auth/authOptions.ts";
import { keepAnAdmin } from "../../worker/auth/roles.ts";

/** A Durable Object's SQL storage, played by Node's own SQLite in memory: the part the dialect uses. */
function memorySqlStorage(): SqlStorage {
  const database = new DatabaseSync(":memory:");
  const exec = (query: string, ...params: unknown[]) => {
    const rows = database.prepare(query).all(...(params as never[])) as Record<string, unknown>[];
    return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
  };
  return { exec } as unknown as SqlStorage;
}

/** Better Auth's tables, made as the accounts object makes them, with the given accounts in them. */
async function accountsDatabase(accounts: readonly { id: string; createdAt: string; role?: string | null }[]): Promise<Kysely<object>> {
  const db = new Kysely<object>({ dialect: new DurableObjectSqliteDialect(memorySqlStorage()) });
  const { runMigrations } = await getMigrations(authOptions(db, "tables-only-signs-nothing-0000000000", "http://localhost", []));
  await runMigrations();
  for (const account of accounts) {
    await sql`insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role) values (${account.id}, ${account.id}, ${`${account.id}@example.com`}, 0, ${account.createdAt}, ${account.createdAt}, ${account.role ?? null})`.execute(db);
  }
  return db;
}

async function rolesOf(db: Kysely<object>): Promise<Record<string, string | null>> {
  const { rows } = await sql<{ id: string; role: string | null }>`select id, role from "user"`.execute(db);
  return Object.fromEntries(rows.map((row) => [row.id, row.role]));
}

describe("keeping an admin", () => {
  test("makes the oldest account admin when none is", async () => {
    const db = await accountsDatabase([
      { id: "later", createdAt: "2026-02-01T00:00:00.000Z", role: "user" },
      { id: "first", createdAt: "2026-01-01T00:00:00.000Z", role: null },
    ]);

    await keepAnAdmin(db);

    assert.deepEqual(await rolesOf(db), { later: "user", first: "admin" });
  });

  test("changes nothing when an account is already admin", async () => {
    const db = await accountsDatabase([
      { id: "first", createdAt: "2026-01-01T00:00:00.000Z", role: "user" },
      { id: "chosen", createdAt: "2026-02-01T00:00:00.000Z", role: "admin" },
    ]);

    await keepAnAdmin(db);

    assert.deepEqual(await rolesOf(db), { first: "user", chosen: "admin" });
  });

  test("does nothing while there are no accounts", async () => {
    const db = await accountsDatabase([]);

    await keepAnAdmin(db);

    assert.deepEqual(await rolesOf(db), {});
  });
});
