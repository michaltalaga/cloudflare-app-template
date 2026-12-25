import { ACCOUNT_LIST_PATH, type AccountNotice, DELETE_ACCOUNT_PATH, isAdmin, SIGN_OUT_PATH, type SignedInUser, signInAddress } from "./accounts.ts";
import { escapeHtml, htmlPage } from "./htmlPage.ts";
import type { ReadyAccount, SignInProvider } from "./signInProvider.ts";

/** What the account page shows. */
export interface AccountView {
  /** Who is signed in, or null. */
  readonly user: SignedInUser | null;
  /** The ways to sign in, when no one is. */
  readonly providers: readonly SignInProvider[];
  /** The accounts one click signs into, or switches to when someone is signed in: only on a developer's own machine. */
  readonly readyAccounts?: readonly ReadyAccount[];
  /** What just happened that the page tells a signed-out user, or null. */
  readonly notice: AccountNotice | null;
}

/** Where one click into an account leads: the app's first page. */
const APP_START = "/";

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
  return htmlPage("Account", view.user === null ? signedOutBody(view) : signedInBody(view.user, view.readyAccounts ?? []));
}

function signedInBody(user: SignedInUser, ready: readonly ReadyAccount[]): string {
  const others = ready.filter(({ name }) => name !== user.name);
  return `<h1>Signed in</h1>
      <p class="user">${escapeHtml(user.name)}</p>
      ${isAdmin(user) ? `<p>Admin</p>\n      <a class="button" href="${ACCOUNT_LIST_PATH}">Every account</a>` : ""}
      ${readyButtons("Switch to", others)}
      <form method="post" action="${SIGN_OUT_PATH}"><button type="submit">Sign out</button></form>
      <details>
        <summary>Delete my account</summary>
        <p>This deletes your account and everything kept with it. It can't be undone.</p>
        <form method="post" action="${DELETE_ACCOUNT_PATH}"><button type="submit">Delete my account for good</button></form>
      </details>`;
}

function signedOutBody(view: AccountView): string {
  const ready = view.readyAccounts ?? [];
  const asking = view.providers.filter(({ id }) => !ready.some(({ providerId }) => providerId === id));
  const choices = view.providers.length === 0
    ? `<p>No way to sign in is set up yet.</p>`
    : [readyButtons("Sign in as", ready), ...asking.map((provider) => button(signInAddress(provider.id), `Sign in with ${provider.label}`))].join("\n      ");
  return `<h1>Sign in</h1>
      ${view.notice === null ? "" : noticeHtml(view.notice)}
      ${choices}`;
}

/** A button for each account one click signs into. */
function readyButtons(verb: string, accounts: readonly ReadyAccount[]): string {
  return accounts.map(({ providerId, name }) => button(signInAddress(providerId, { as: name, to: APP_START }), `${verb} ${name}`)).join("\n      ");
}

function button(address: string, label: string): string {
  return `<a class="button" href="${escapeHtml(address)}">${escapeHtml(label)}</a>`;
}

function noticeHtml(notice: AccountNotice): string {
  const { text, problem } = NOTICES[notice];
  return `<p role="${problem ? "alert" : "status"}">${text}</p>`;
}
