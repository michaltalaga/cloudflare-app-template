import { SIGN_IN_PATH, SIGN_OUT_PATH, type SignedInUser } from "./accounts.ts";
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

/** A plain account page: who is signed in and a way to sign out, or a button for each way to sign in. */
export function accountPage(view: AccountView): Response {
  const body = view.user === null ? signedOutBody(view) : signedInBody(view.user);
  return new Response(page(body), { headers: { "content-type": "text/html; charset=utf-8" } });
}

function signedInBody(user: SignedInUser): string {
  return `<h1>Signed in</h1>
      <p class="user">${escapeHtml(user.name)}</p>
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

function page(body: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Account</title>
    <link rel="icon" href="data:," />
    <style>
      /* Liberation Sans looks the same in every Linux browser the tests run in; see .claude/rules/cloudflare.md. */
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: "Liberation Sans", Arial, sans-serif;
        background: #f5f4f0;
        color: #1f1e1b;
      }
      main { display: grid; gap: 0.75rem; justify-items: center; }
      .button, button {
        display: block;
        min-width: 14rem;
        padding: 0.6rem 1rem;
        border: 1px solid #1f1e1b;
        border-radius: 0.4rem;
        background: #fff;
        color: inherit;
        font: inherit;
        text-align: center;
        text-decoration: none;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <main>
      ${body}
    </main>
  </body>
</html>
`;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text as HTML shows it, so a name can't add markup to the page. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}
