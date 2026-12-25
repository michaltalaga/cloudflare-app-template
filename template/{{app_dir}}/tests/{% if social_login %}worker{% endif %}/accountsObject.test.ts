import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test, type TestContext } from "node:test";
import { Kysely, sql } from "kysely";
import { DurableObjectSqliteDialect } from "kysely-durable-objects";
import { startLocalSignIn } from "../../infra/signIn/localSignIn.ts";
import { accountPageTelling, signInAddress, type SignInWishes } from "../../worker/auth/accounts.ts";
import { accountsObject } from "../../worker/auth/accountsObject.ts";
import { testProvider } from "../../worker/auth/providers.ts";
import type { SignInProvider, WorkerSettings } from "../../worker/auth/signInProvider.ts";
import { memorySqlStorage } from "./memorySqlStorage.ts";

const APP = "http://localhost:8787";
const SECRET = "accounts-object-tests-only-000000000000";
/** Better Auth's session cookie on an app served over plain HTTP. */
const SESSION_COOKIE = "better-auth.session_token";
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Older than Better Auth's freshness limit for deleting an account (a day, by default). */
const LONG_AGO_MS = 2 * DAY_MS;

/** An accounts object as the Worker starts it, with its tables made, and its database to look into. */
async function startedAccounts(providers: readonly SignInProvider[] = [], settings: WorkerSettings = { BETTER_AUTH_SECRET: SECRET }) {
  const storage = memorySqlStorage();
  let started: Promise<unknown> = Promise.resolve();
  const AccountsObject = accountsObject(providers);
  const state = {
    storage: { sql: storage },
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
      const running = callback();
      started = running;
      return running;
    },
  };
  const object = new AccountsObject(state, settings);
  await started;
  return { object, db: new Kysely<object>({ dialect: new DurableObjectSqliteDialect(storage) }) };
}

/** Puts an account in, signed in the given time ago, and returns the cookie its browser sends. */
async function signedIn(db: Kysely<object>, id: string, options: { joinedAt: string; signedInAgoMs: number; role?: string }): Promise<string> {
  const signedInAt = new Date(Date.now() - options.signedInAgoMs).toISOString();
  const expiresAt = new Date(Date.now() + DAY_MS * 7).toISOString();
  const token = `token-${id}`;
  await sql`insert into "user" (id, name, email, emailVerified, createdAt, updatedAt, role) values (${id}, ${id}, ${`${id}@example.com`}, 0, ${options.joinedAt}, ${options.joinedAt}, ${options.role ?? "user"})`.execute(db);
  await sql`insert into "session" (id, token, userId, expiresAt, createdAt, updatedAt) values (${`session-${id}`}, ${token}, ${id}, ${expiresAt}, ${signedInAt}, ${signedInAt})`.execute(db);
  return `${SESSION_COOKIE}=${await signedCookieValue(token)}`;
}

/** A cookie value signed as Better Auth signs its session cookie. */
async function signedCookieValue(value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return encodeURIComponent(`${value}.${btoa(String.fromCharCode(...signature))}`);
}

function postDelete(cookie: string, origin = APP): Request {
  return new Request(`${APP}/account/delete`, { method: "POST", headers: { cookie, origin } });
}

async function idsIn(db: Kysely<object>, table: "user" | "session"): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`select id from ${sql.table(table)} order by id`.execute(db);
  return rows.map((row) => row.id);
}

async function roleOf(db: Kysely<object>, id: string): Promise<string | null> {
  const { rows } = await sql<{ role: string | null }>`select role from "user" where id = ${id}`.execute(db);
  return rows[0]?.role ?? null;
}

const clearsSessionCookie = (response: Response) => response.headers.getSetCookie().some((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`) && /max-age=0/i.test(cookie));

describe("deleting an account", () => {
  test("deletes the account and its sessions of a user who signed in lately, and tells them on the account page", async () => {
    const { object, db } = await startedAccounts();
    const leaving = await signedIn(db, "leaving", { joinedAt: "2026-01-02T00:00:00.000Z", signedInAgoMs: HOUR_MS });
    await signedIn(db, "staying", { joinedAt: "2026-01-01T00:00:00.000Z", signedInAgoMs: HOUR_MS, role: "admin" });

    const response = await object.fetch(postDelete(leaving));

    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), accountPageTelling("deleted"));
    assert.ok(clearsSessionCookie(response));
    assert.deepEqual(await idsIn(db, "user"), ["staying"]);
    assert.deepEqual(await idsIn(db, "session"), ["session-staying"]);
  });

  test("from a session signed in long ago, keeps the account, signs the user out and asks them to sign in again first", async () => {
    const { object, db } = await startedAccounts();
    const leaving = await signedIn(db, "leaving", { joinedAt: "2026-01-01T00:00:00.000Z", signedInAgoMs: LONG_AGO_MS });

    const response = await object.fetch(postDelete(leaving));

    assert.equal(response.headers.get("location"), accountPageTelling("signInToDelete"));
    assert.ok(clearsSessionCookie(response));
    assert.deepEqual(await idsIn(db, "user"), ["leaving"]);
    assert.deepEqual(await idsIn(db, "session"), []);
  });

  test("refuses a form posted from another site", async () => {
    const { object, db } = await startedAccounts();
    const leaving = await signedIn(db, "leaving", { joinedAt: "2026-01-01T00:00:00.000Z", signedInAgoMs: HOUR_MS });

    const response = await object.fetch(postDelete(leaving, "https://elsewhere.example.com"));

    assert.equal(response.status, 403);
    assert.deepEqual(await idsIn(db, "user"), ["leaving"]);
    assert.deepEqual(await idsIn(db, "session"), ["session-leaving"]);
  });

  test("when the admin deletes their account, the oldest account left becomes admin", async () => {
    const { object, db } = await startedAccounts();
    const admin = await signedIn(db, "admin", { joinedAt: "2026-01-01T00:00:00.000Z", signedInAgoMs: HOUR_MS, role: "admin" });
    await signedIn(db, "newest", { joinedAt: "2026-03-01T00:00:00.000Z", signedInAgoMs: HOUR_MS });
    await signedIn(db, "older", { joinedAt: "2026-02-01T00:00:00.000Z", signedInAgoMs: HOUR_MS });

    await object.fetch(postDelete(admin));

    assert.equal(await roleOf(db, "older"), "admin");
    assert.equal(await roleOf(db, "newest"), "user");
  });
});

describe("signing in to an account on the developer's own machine", () => {
  /** The accounts object of an app run locally, beside its stand-in provider, and a browser's way through a sign-in. */
  async function localApp(t: TestContext) {
    const { settings, stop } = await startLocalSignIn("Admin", ["Player 1"]);
    t.after(stop);
    const { object, db } = await startedAccounts([testProvider], settings);
    /** Follows a sign-in to its end: where it leads, and as whom. */
    const signIn = async (wishes: SignInWishes) => {
      const started = await object.fetch(new Request(`${APP}${signInAddress("test", wishes)}`));
      const cookie = cookiesSetBy(started);
      const answered = await fetch(started.headers.get("location") ?? "", { redirect: "manual" });
      const back = await object.fetch(new Request(answered.headers.get("location") ?? "", { headers: { cookie } }));
      const session = await object.fetch(new Request(`${APP}/api/auth/get-session`, { headers: { cookie: cookiesSetBy(back) } }));
      const { user } = (await session.json()) as { user: { id: string; name: string; role: string } };
      return { leadsTo: new URL(back.headers.get("location") ?? "", APP).href, user };
    };
    return { signIn, db };
  }
  const cookiesSetBy = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

  test("needs no provider's page, and leads to the page asked for", async (t) => {
    const { signIn } = await localApp(t);

    const { user, leadsTo } = await signIn({ as: "Admin", to: "/camp?game=1" });

    assert.equal(user.name, "Admin");
    assert.equal(leadsTo, `${APP}/camp?game=1`);
  });

  test("makes the admin's account admin whoever came before it, the others players, and finds each again", async (t) => {
    const { signIn, db } = await localApp(t);

    const player = await signIn({ as: "Player 1" });
    const admin = await signIn({ as: "Admin" });
    const adminAgain = await signIn({ as: "Admin" });

    assert.equal(admin.user.role, "admin");
    assert.equal(player.user.role, "user");
    assert.equal(adminAgain.user.id, admin.user.id);
    assert.equal((await idsIn(db, "user")).length, 2);
  });

  test("leads to the app's first page when none is asked for", async (t) => {
    const { signIn } = await localApp(t);

    assert.equal((await signIn({ as: "Player 1" })).leadsTo, `${APP}/`);
  });

  test("leads to the app's first page when the page asked for is another site's", async (t) => {
    const { signIn } = await localApp(t);

    for (const to of ["https://elsewhere.example.com/", "//elsewhere.example.com", "/\\elsewhere.example.com", "http://"]) {
      assert.equal((await signIn({ as: "Admin", to })).leadsTo, `${APP}/`);
    }
    assert.equal(new URL((await signIn({ as: "Admin", to: "/.//elsewhere.example.com" })).leadsTo).origin, APP);
  });

  test("is no setting of the deployed Worker", () => {
    const deployed = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");

    assert.ok(!deployed.includes("TEST_SIGN_IN"));
  });
});
