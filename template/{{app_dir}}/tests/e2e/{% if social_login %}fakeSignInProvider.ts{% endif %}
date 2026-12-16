// A stand-in sign-in provider for the browser tests: a small OAuth server whose sign-in page signs in a
// test player with a click. playwright.config.ts starts it (`node tests/e2e/fakeSignInProvider.ts <port>`)
// and points the Worker's test provider at it.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";

/** The player the tests sign in, as the user-info answer gives them. Being the first, their account is admin. */
export const TEST_PLAYER = { id: "test-player", name: "Test Player", email: "test-player@example.com", email_verified: true };
/** Another player, signed in only after the first, for what an account that isn't admin sees. */
export const SECOND_PLAYER = { id: "second-player", name: "Second Player", email: "second-player@example.com", email_verified: true };
/** A player who deletes their account, signed in only after the first, so never the admin. */
export const LEAVING_PLAYER = { id: "leaving-player", name: "Leaving Player", email: "leaving-player@example.com", email_verified: true };
const PLAYERS = [TEST_PLAYER, SECOND_PLAYER, LEAVING_PLAYER];
const TOKEN_LIFETIME_SECONDS = 3600;

/** The authorization code and the access token name the player they were handed out for. */
const codeFor = (player: (typeof PLAYERS)[number]) => `code-${player.id}`;
const tokenFor = (player: (typeof PLAYERS)[number]) => `token-${player.id}`;

/** Answers the three steps of an OAuth sign-in, and anything else with 200 so Playwright sees it is up. */
function answer(request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/authorize") return signInPage(url, response);
  if (url.pathname === "/token") return void readForm(request).then((form) => answerToken(form, response));
  if (url.pathname === "/userinfo") {
    const player = PLAYERS.find((candidate) => request.headers.authorization === `Bearer ${tokenFor(candidate)}`);
    return player === undefined ? sendJson(response, { error: "invalid_token" }, 401) : sendJson(response, player);
  }
  response.end("Test sign-in provider");
}

/** Swaps the code for an access token that names the same player. */
function answerToken(form: URLSearchParams, response: ServerResponse): void {
  const player = PLAYERS.find((candidate) => form.get("code") === codeFor(candidate));
  if (player === undefined) return sendJson(response, { error: "invalid_grant" }, 400);
  sendJson(response, { access_token: tokenFor(player), token_type: "Bearer", expires_in: TOKEN_LIFETIME_SECONDS });
}

/** The provider's sign-in page: a link back to the app for each player, with their code and the app's state. */
function signInPage(url: URL, response: ServerResponse): void {
  const links = PLAYERS.map((player) => {
    const back = new URL(url.searchParams.get("redirect_uri") ?? "");
    back.searchParams.set("code", codeFor(player));
    back.searchParams.set("state", url.searchParams.get("state") ?? "");
    const href = back.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    return `<p><a href="${href}">Sign in as ${player.name}</a></p>`;
  });
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.end(`<!doctype html><html lang="en"><head><title>Test sign-in</title><link rel="icon" href="data:," /></head>
<body><h1>Test sign-in</h1>${links.join("")}</body></html>`);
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer(answer).listen(Number(process.argv[2]), "127.0.0.1");
}
