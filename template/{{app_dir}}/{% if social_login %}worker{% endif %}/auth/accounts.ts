// What the rest of the Worker uses to reach the accounts Durable Object: which requests it answers, and who
// is signed in.

/** Where Better Auth answers: callbacks from providers, the session, signing out. */
export const AUTH_PATH = "/api/auth";
/** The app's first page, where a sign-in leads unless it names another. */
export const APP_START_PATH = "/";
/** The account page: who is signed in, or the ways to sign in. */
export const ACCOUNT_PAGE_PATH = "/account";
/** Followed by a provider's id, starts signing in with it. */
export const SIGN_IN_PATH = "/account/sign-in/";
/** A form posted here signs the user out. */
export const SIGN_OUT_PATH = "/account/sign-out";
/** Every account, for an admin. */
export const ACCOUNT_LIST_PATH = "/account/all";
/** A form posted here deletes the signed-in user's account. */
export const DELETE_ACCOUNT_PATH = "/account/delete";

/** What the account page's address says just happened, as the name in its query: Better Auth's own for a failed sign-in. */
const ACCOUNT_NOTICES = { signInFailed: "error", deleted: "deleted", signInToDelete: "sign-in-to-delete" } as const;
/** What just happened that the account page tells the user: a sign-in failed, their account was deleted, or deleting it needs a fresh sign-in. */
export type AccountNotice = keyof typeof ACCOUNT_NOTICES;

/** The role that may see and manage every account. The first account to sign in gets it (roles.ts). */
export const ADMIN_ROLE = "admin";
/** The most accounts the account list shows at once. */
const ACCOUNT_LIST_LIMIT = 1000;

/** Every account lives in this one Durable Object. */
const ACCOUNTS_OBJECT_NAME = "accounts";

/** The Durable Object binding of the accounts object: the part of Cloudflare's type that the Worker uses. */
export interface AccountsNamespace {
  getByName(name: string): { fetch(request: Request): Promise<Response> };
}

/** A signed-in user, as Better Auth keeps them. Their id names their data. */
export interface SignedInUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  /** Better Auth's roles, comma-separated, such as "admin"; null for an account made before roles existed. */
  readonly role?: string | null;
}

/** An account as an admin sees it in the list of every account. */
export interface AccountSummary extends SignedInUser {
  readonly createdAt: string;
  readonly banned?: boolean | null;
}

/** Every account, or as many as fit on the list, and how many there are in all. */
export interface AccountList {
  readonly accounts: readonly AccountSummary[];
  readonly total: number;
}

/** Whether this user has the admin role. */
export function isAdmin(user: SignedInUser | null): boolean {
  return user?.role?.split(",").includes(ADMIN_ROLE) ?? false;
}

/** Whether the accounts Durable Object answers this path. */
export function isAccountsPath(pathname: string): boolean {
  return pathname.startsWith(`${AUTH_PATH}/`) || pathname.startsWith(SIGN_IN_PATH) || pathname === SIGN_OUT_PATH || pathname === DELETE_ACCOUNT_PATH;
}

/** What a sign-in may name besides the provider, in the address that starts it. */
export interface SignInWishes {
  /** The account to sign in to, by a name its provider knows. */
  readonly as?: string;
  /** The page of the app to come back to, instead of its first page. */
  readonly to?: string;
}

/** The address that starts signing in with a provider. */
export function signInAddress(providerId: string, wishes: SignInWishes = {}): string {
  const query = new URLSearchParams({ ...wishes }).toString();
  return `${SIGN_IN_PATH}${encodeURIComponent(providerId)}${query === "" ? "" : `?${query}`}`;
}

/** What the address that started a sign-in names. A page to come back to is only ever one of the app's own. */
export function signInWishesOf(url: URL): SignInWishes {
  const as = url.searchParams.get("as");
  const to = url.searchParams.get("to");
  const page = to === null || !URL.canParse(to, url.origin) ? null : new URL(to, url.origin);
  return { ...(as === null ? {} : { as }), ...(page === null || page.origin !== url.origin ? {} : { to: page.href }) };
}

/** The account page's address, telling the user what just happened. */
export function accountPageTelling(notice: AccountNotice): string {
  return `${ACCOUNT_PAGE_PATH}?${ACCOUNT_NOTICES[notice]}`;
}

/** What the account page's address says just happened, or null. */
export function accountNoticeOf(query: URLSearchParams): AccountNotice | null {
  return (Object.keys(ACCOUNT_NOTICES) as AccountNotice[]).find((notice) => query.has(ACCOUNT_NOTICES[notice])) ?? null;
}

/** Hands a request to the accounts Durable Object. */
export function forwardToAccounts(request: Request, accounts: AccountsNamespace): Promise<Response> {
  return accounts.getByName(ACCOUNTS_OBJECT_NAME).fetch(request);
}

/** The user signed in with this request's cookies, or null. */
export async function readSignedInUser(request: Request, accounts: AccountsNamespace): Promise<SignedInUser | null> {
  const session = await askAsUser<{ user: SignedInUser } | null>(request, accounts, "/get-session");
  return session?.user ?? null;
}

/** Every account, oldest first, when the user signed in with this request's cookies is an admin; otherwise null. */
export async function listAccounts(request: Request, accounts: AccountsNamespace): Promise<AccountList | null> {
  const list = await askAsUser<{ users: AccountSummary[]; total: number }>(request, accounts, `/admin/list-users?sortBy=createdAt&limit=${ACCOUNT_LIST_LIMIT}`);
  return list === null ? null : { accounts: list.users, total: list.total };
}

/** Asks Better Auth, with the request's cookies, for what it answers at the given path; null when it refuses. */
async function askAsUser<T>(request: Request, accounts: AccountsNamespace, path: string): Promise<T | null> {
  const cookie = request.headers.get("cookie");
  if (cookie === null) return null;
  const response = await forwardToAccounts(new Request(new URL(`${AUTH_PATH}${path}`, request.url), { headers: { cookie } }), accounts);
  if (!response.ok) return null;
  return (await response.json()) as T;
}
