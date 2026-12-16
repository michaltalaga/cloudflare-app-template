// A stand-in sign-in provider for the browser tests: a small OAuth server whose sign-in page signs in one
// test player with a click. playwright.config.ts starts it (`node tests/e2e/fakeSignInProvider.ts <port>`)
// and points the Worker's test provider at it.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";

/** The player this provider signs in, as its user-info answer gives them. */
export const TEST_PLAYER = { id: "test-player", name: "Test Player", email: "test-player@example.com", email_verified: true };
/** The one authorization code and access token this provider hands out. */
const CODE = "test-code";
const ACCESS_TOKEN = "test-access-token";
const TOKEN_LIFETIME_SECONDS = 3600;

/** Answers the three steps of an OAuth sign-in, and anything else with 200 so Playwright sees it is up. */
function answer(request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (url.pathname === "/authorize") return signInPage(url, response);
  if (url.pathname === "/token") return sendJson(response, { access_token: ACCESS_TOKEN, token_type: "Bearer", expires_in: TOKEN_LIFETIME_SECONDS });
  if (url.pathname === "/userinfo") {
    if (request.headers.authorization !== `Bearer ${ACCESS_TOKEN}`) return sendJson(response, { error: "invalid_token" }, 401);
    return sendJson(response, TEST_PLAYER);
  }
  response.end("Test sign-in provider");
}

/** The provider's sign-in page: one link back to the app with the code and the app's state. */
function signInPage(url: URL, response: ServerResponse): void {
  const back = new URL(url.searchParams.get("redirect_uri") ?? "");
  back.searchParams.set("code", CODE);
  back.searchParams.set("state", url.searchParams.get("state") ?? "");
  const href = back.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.end(`<!doctype html><html lang="en"><head><title>Test sign-in</title><link rel="icon" href="data:," /></head>
<body><h1>Test sign-in</h1><a href="${href}">Sign in as ${TEST_PLAYER.name}</a></body></html>`);
}

function sendJson(response: ServerResponse, body: object, status = 200): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer(answer).listen(Number(process.argv[2]), "127.0.0.1");
}
