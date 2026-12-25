// A stand-in sign-in provider: a small OAuth server that signs in whoever asks, as one of the accounts it is given. The browser
// tests sign in at it, and so does an app run on a developer's own machine (localSignIn.ts). It is never deployed.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

/** An account it can sign in, as its user-info answer gives it. */
export interface StandInAccount {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly email_verified: boolean;
}

const TOKEN_LIFETIME_SECONDS = 3600;

/** The authorization code and the access token name the account they were handed out for. */
const codeFor = (account: StandInAccount) => `code-${account.id}`;
const tokenFor = (account: StandInAccount) => `token-${account.id}`;

/** The server, not yet listening. */
export function standInProvider(accounts: readonly StandInAccount[]): Server {
  return createServer((request, response) => answer(accounts, request, response));
}

/** Answers the three steps of an OAuth sign-in, and anything else with 200, so whoever waits for it sees it is up. */
function answer(accounts: readonly StandInAccount[], request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/authorize") return authorize(accounts, url, response);
  if (url.pathname === "/token") return void readForm(request).then((form) => answerToken(accounts, form, response));
  if (url.pathname === "/userinfo") {
    const account = accounts.find((candidate) => request.headers.authorization === `Bearer ${tokenFor(candidate)}`);
    return account === undefined ? sendJson(response, { error: "invalid_token" }, 401) : sendJson(response, account);
  }
  response.end("Stand-in sign-in provider");
}

/** Signs straight into the account that the app's login hint names; without one, asks which. */
function authorize(accounts: readonly StandInAccount[], url: URL, response: ServerResponse): void {
  const hinted = accounts.find((account) => account.name === url.searchParams.get("login_hint"));
  if (hinted === undefined) return signInPage(accounts, url, response);
  response.writeHead(302, { location: backToApp(hinted, url) }).end();
}

/** Swaps the code for an access token that names the same account. */
function answerToken(accounts: readonly StandInAccount[], form: URLSearchParams, response: ServerResponse): void {
  const account = accounts.find((candidate) => form.get("code") === codeFor(candidate));
  if (account === undefined) return sendJson(response, { error: "invalid_grant" }, 400);
  sendJson(response, { access_token: tokenFor(account), token_type: "Bearer", expires_in: TOKEN_LIFETIME_SECONDS });
}

/** The provider's sign-in page: a link back to the app for each account. */
function signInPage(accounts: readonly StandInAccount[], url: URL, response: ServerResponse): void {
  const links = accounts.map((account) => {
    const href = backToApp(account, url).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    return `<p><a href="${href}">Sign in as ${account.name}</a></p>`;
  });
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.end(`<!doctype html><html lang="en"><head><title>Test sign-in</title><link rel="icon" href="data:," /></head>
<body><h1>Test sign-in</h1>${links.join("")}</body></html>`);
}

/** The app's address to come back to, with the account's code and the app's state. */
function backToApp(account: StandInAccount, url: URL): string {
  const back = new URL(url.searchParams.get("redirect_uri") ?? "");
  back.searchParams.set("code", codeFor(account));
  back.searchParams.set("state", url.searchParams.get("state") ?? "");
  return back.href;
}

/** The form a token request sends. */
async function readForm(request: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(response: ServerResponse, body: object, status = 200): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}
