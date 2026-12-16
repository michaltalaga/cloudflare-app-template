import { ACCOUNT_LIST_PATH, isAdmin, SIGN_IN_PATH, SIGN_OUT_PATH, type SignedInUser } from "./accounts.ts";
import { escapeHtml, htmlPage } from "./htmlPage.ts";
import type { SignInProvider } from "./signInProvider.ts";

/** What the account page shows. */
export interface AccountView {
  /** Who is signed in, or null. */
  readonly user: SignedInUser | null;
  /** The ways to sign in, when no one is. */
  readonly providers: readonly SignInProvider[];
  /** Whether the last sign-in failed. */
  readonly signInFailed: boolean;
}

/** A plain account page: who is signed in, a way to sign out and, for an admin, to every account; or a button for each way to sign in. */
export function accountPage(view: AccountView): Response {
  return htmlPage("Account", view.user === null ? signedOutBody(view) : signedInBody(view.user));
}

function signedInBody(user: SignedInUser): string {
  return `<h1>Signed in</h1>
      <p class="user">${escapeHtml(user.name)}</p>
      ${isAdmin(user) ? `<p>Admin</p>\n      <a class="button" href="${ACCOUNT_LIST_PATH}">Every account</a>` : ""}
      <form method="post" action="${SIGN_OUT_PATH}"><button type="submit">Sign out</button></form>`;
}

function signedOutBody(view: AccountView): string {
  const failure = view.signInFailed ? `<p role="alert">Signing in didn't work. Try again.</p>` : "";
  const choices = view.providers.length === 0
    ? `<p>No way to sign in is set up yet.</p>`
    : view.providers.map((provider) => `<a class="button" href="${SIGN_IN_PATH}${encodeURIComponent(provider.id)}">Sign in with ${escapeHtml(provider.label)}</a>`).join("\n      ");
  return `<h1>Sign in</h1>
      ${failure}
      ${choices}`;
}
