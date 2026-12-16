// What the rest of the Worker uses to reach the accounts Durable Object: which requests it answers, and who
// is signed in.

/** Where Better Auth answers: callbacks from providers, the session, signing out. */
export const AUTH_PATH = "/api/auth";
/** The account page: who is signed in, or the ways to sign in. */
export const ACCOUNT_PAGE_PATH = "/account";
/** Followed by a provider's id, starts signing in with it. */
export const SIGN_IN_PATH = "/account/sign-in/";
/** A form posted here signs the user out. */
export const SIGN_OUT_PATH = "/account/sign-out";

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
}

/** Whether the accounts Durable Object answers this path. */
export function isAccountsPath(pathname: string): boolean {
  return pathname.startsWith(`${AUTH_PATH}/`) || pathname.startsWith(SIGN_IN_PATH) || pathname === SIGN_OUT_PATH;
}

/** Hands a request to the accounts Durable Object. */
export function forwardToAccounts(request: Request, accounts: AccountsNamespace): Promise<Response> {
  return accounts.getByName(ACCOUNTS_OBJECT_NAME).fetch(request);
}

/** The user signed in with this request's cookies, or null. */
export async function readSignedInUser(request: Request, accounts: AccountsNamespace): Promise<SignedInUser | null> {
  const cookie = request.headers.get("cookie");
  if (cookie === null) return null;
  const sessionRequest = new Request(new URL(`${AUTH_PATH}/get-session`, request.url), { headers: { cookie } });
  const response = await forwardToAccounts(sessionRequest, accounts);
  if (!response.ok) return null;
  const session = (await response.json()) as { user: SignedInUser } | null;
  return session?.user ?? null;
}
