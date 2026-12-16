import { ACCOUNT_LIST_PATH, type AccountNotice, DELETE_ACCOUNT_PATH, isAdmin, SIGN_IN_PATH, SIGN_OUT_PATH, type SignedInUser } from "./accounts.ts";
import { escapeHtml, htmlPage } from "./htmlPage.ts";
import type { SignInProvider } from "./signInProvider.ts";

/** What the account page shows. */
export interface AccountView {
  /** Who is signed in, or null. */
  readonly user: SignedInUser | null;
  /** The ways to sign in, when no one is. */
  readonly providers: readonly SignInProvider[];
  /** What just happened that the page tells a signed-out user, or null. */
  readonly notice: AccountNotice | null;
}

/** What the page says for each notice, and whether it reports a problem. */
const NOTICES: Readonly<Record<AccountNotice, { readonly text: string; readonly problem: boolean }>> = {
  signInFailed: { text: "Signing in didn't work. Try again.", problem: true },
  deleted: { text: "Your account is deleted.", problem: false },
  signInToDelete: { text: "To delete your account, sign in again, then delete it.", problem: true },
};

/**
 * A plain account page: who is signed in, a way to sign out, to delete the account and, for an admin, to
 * every account; or a button for each way to sign in.
 */
export function accountPage(view: AccountView): Response {
  return htmlPage("Account", view.user === null ? signedOutBody(view) : signedInBody(view.user));
}

function signedInBody(user: SignedInUser): string {
  return `<h1>Signed in</h1>
      <p class="user">${escapeHtml(user.name)}</p>
      ${isAdmin(user) ? `<p>Admin</p>\n      <a class="button" href="${ACCOUNT_LIST_PATH}">Every account</a>` : ""}
      <form method="post" action="${SIGN_OUT_PATH}"><button type="submit">Sign out</button></form>
      <details>
        <summary>Delete my account</summary>
        <p>This deletes your account and everything kept with it. It can't be undone.</p>
        <form method="post" action="${DELETE_ACCOUNT_PATH}"><button type="submit">Delete my account for good</button></form>
      </details>`;
}

function signedOutBody(view: AccountView): string {
  const choices = view.providers.length === 0
    ? `<p>No way to sign in is set up yet.</p>`
    : view.providers.map((provider) => `<a class="button" href="${SIGN_IN_PATH}${encodeURIComponent(provider.id)}">Sign in with ${escapeHtml(provider.label)}</a>`).join("\n      ");
  return `<h1>Sign in</h1>
      ${view.notice === null ? "" : noticeHtml(view.notice)}
      ${choices}`;
}

function noticeHtml(notice: AccountNotice): string {
  const { text, problem } = NOTICES[notice];
  return `<p role="${problem ? "alert" : "status"}">${text}</p>`;
}
