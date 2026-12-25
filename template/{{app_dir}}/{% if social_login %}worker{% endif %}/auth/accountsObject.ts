import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { Kysely } from "kysely";
import { DurableObjectSqliteDialect, type SqlStorage } from "kysely-durable-objects";
import { ACCOUNT_PAGE_PATH, accountPageTelling, APP_START_PATH, DELETE_ACCOUNT_PATH, SIGN_IN_PATH, SIGN_OUT_PATH, type SignInWishes, signInWishesOf } from "./accounts.ts";
import { authOptions } from "./authOptions.ts";
import { keepAnAdmin } from "./roles.ts";
import { offeredProviders, signInSecret, type SignInProvider, type WorkerSettings } from "./signInProvider.ts";

/** The Durable Object's state: the part of Cloudflare's type that the accounts object uses. */
export interface AccountsState {
  readonly storage: { readonly sql: SqlStorage };
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

type Auth = ReturnType<typeof betterAuth>;

/** Tables are made for this origin and no providers: Better Auth's tables are the same for every one. */
const SCHEMA_ORIGIN = "http://localhost";
/** Making tables signs nothing, so it needs no real secret. */
const SCHEMA_SECRET = "tables-only-signs-nothing-0000000000";

/**
 * The Durable Object class that keeps every account and session, in its own SQLite database. Better Auth
 * answers in it: signing in with the given providers, the callbacks from them, sessions, signing out,
 * deleting an account.
 */
export function accountsObject(providers: readonly SignInProvider[]) {
  return class AccountsObject {
    readonly #db: Kysely<object>;
    readonly #settings: WorkerSettings;
    /** Better Auth for each origin the app is reached at, since the addresses it gives providers name it. */
    readonly #auths = new Map<string, Auth>();

    constructor(state: AccountsState, settings: WorkerSettings) {
      this.#db = new Kysely({ dialect: new DurableObjectSqliteDialect(state.storage.sql) });
      this.#settings = settings;
      void state.blockConcurrencyWhile(() => this.#createTables());
    }

    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      const auth = this.#authFor(url.origin);
      if (auth === null) return new Response("Sign-in isn't set up: the Worker has no BETTER_AUTH_SECRET.", { status: 503 });
      if (url.pathname.startsWith(SIGN_IN_PATH) && request.method === "GET") return signIn(auth, request, url.pathname.slice(SIGN_IN_PATH.length), signInWishesOf(url));
      if (url.pathname === SIGN_OUT_PATH && request.method === "POST") return signOut(auth, request);
      if (url.pathname === DELETE_ACCOUNT_PATH && request.method === "POST") return deleteAccount(auth, request);
      return auth.handler(request);
    }

    /** Creates or extends Better Auth's tables to match the installed version, and makes sure an account is admin. */
    async #createTables(): Promise<void> {
      const { runMigrations } = await getMigrations(authOptions(this.#db, SCHEMA_SECRET, SCHEMA_ORIGIN, []));
      await runMigrations();
      await keepAnAdmin(this.#db);
    }

    #authFor(origin: string): Auth | null {
      const secret = signInSecret(this.#settings);
      if (secret === null) return null;
      let auth = this.#auths.get(origin);
      if (auth === undefined) {
        auth = betterAuth(authOptions(this.#db, secret, origin, offeredProviders(providers, this.#settings, origin)));
        this.#auths.set(origin, auth);
      }
      return auth;
    }
  };
}

/** Sends the browser to the provider's sign-in page, with the cookie Better Auth checks when it comes back. */
async function signIn(auth: Auth, request: Request, providerId: string, wishes: SignInWishes): Promise<Response> {
  const started = await auth.api.signInSocial({
    body: { provider: providerId, callbackURL: wishes.to ?? APP_START_PATH, errorCallbackURL: ACCOUNT_PAGE_PATH, ...(wishes.as === undefined ? {} : { loginHint: wishes.as }) },
    headers: request.headers,
    asResponse: true,
  });
  if (!started.ok) return started;
  const { url } = (await started.json()) as { url: string };
  return redirect(url, started.headers);
}

/** Signs the user out, from a form on the app's own page only, and shows the account page. */
async function signOut(auth: Auth, request: Request): Promise<Response> {
  if (!fromOwnPage(request)) return new Response("Sign out from the app's own page.", { status: 403 });
  const signedOut = await auth.api.signOut({ headers: request.headers, asResponse: true });
  return redirect(ACCOUNT_PAGE_PATH, signedOut.headers);
}

/**
 * Deletes the signed-in user's account and its sessions, from a form on the app's own page only. Better Auth
 * deletes only from a session signed in lately; from an older one, the user is signed out and asked to sign
 * in again first.
 */
async function deleteAccount(auth: Auth, request: Request): Promise<Response> {
  if (!fromOwnPage(request)) return new Response("Delete your account from the app's own page.", { status: 403 });
  const deleted = await auth.api.deleteUser({ body: {}, headers: request.headers, asResponse: true });
  if (deleted.ok) return redirect(accountPageTelling("deleted"), deleted.headers);
  const signedOut = await auth.api.signOut({ headers: request.headers, asResponse: true });
  return redirect(accountPageTelling("signInToDelete"), signedOut.headers);
}

/** Whether a form was posted from the app's own page, not from another site. */
function fromOwnPage(request: Request): boolean {
  return request.headers.get("origin") === new URL(request.url).origin;
}

/** A redirect that keeps the cookies Better Auth set. */
function redirect(location: string, from: Headers): Response {
  const headers = new Headers({ location });
  for (const cookie of from.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}
