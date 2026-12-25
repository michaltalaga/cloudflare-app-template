import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { github, google, testProvider } from "../../worker/auth/providers.ts";
import { offeredProviders, readyAccounts } from "../../worker/auth/signInProvider.ts";

const DEPLOYED = "https://app.example.com";
const LOCAL = "http://127.0.0.1:8788";
const SECRET = { BETTER_AUTH_SECRET: "a-secret" };
const GOOGLE = { GOOGLE_CLIENT_ID: "google-id", GOOGLE_CLIENT_SECRET: "google-secret" };
const GITHUB = { GITHUB_CLIENT_ID: "github-id", GITHUB_CLIENT_SECRET: "github-secret" };
const TEST_SERVER = { TEST_SIGN_IN_URL: "http://127.0.0.1:8789" };

const offeredIds = (settings: Record<string, string>, origin: string) => offeredProviders([google, github, testProvider], settings, origin).map(({ provider }) => provider.id);

describe("offered providers", () => {
  test("offers each provider whose client ID and secret are set, in the order given", () => {
    assert.deepEqual(offeredIds({ ...SECRET, ...GITHUB, ...GOOGLE }, DEPLOYED), ["google", "github"]);
  });

  test("offers nothing without the secret that signs sessions", () => {
    assert.deepEqual(offeredIds({ ...GOOGLE, ...GITHUB }, DEPLOYED), []);
  });

  test("skips a provider missing its client secret, or with an empty one", () => {
    assert.deepEqual(offeredIds({ ...SECRET, GOOGLE_CLIENT_ID: "google-id", ...GITHUB, GITHUB_CLIENT_SECRET: "" }, DEPLOYED), []);
  });

  test("gives a built-in provider its client ID and secret", () => {
    const [offered] = offeredProviders([google], { ...SECRET, ...GOOGLE }, DEPLOYED);
    assert.deepEqual(offered?.setup, { kind: "built-in", clientId: "google-id", clientSecret: "google-secret" });
  });
});

describe("test provider", () => {
  test("is offered to an app on a local address when its server is named", () => {
    assert.deepEqual(offeredIds({ ...SECRET, ...TEST_SERVER }, LOCAL), ["test"]);
  });

  test("is never offered to the deployed app, even with its server named", () => {
    assert.deepEqual(offeredIds({ ...SECRET, ...TEST_SERVER }, DEPLOYED), []);
  });

  test("is not offered without its server", () => {
    assert.deepEqual(offeredIds(SECRET, LOCAL), []);
  });

  test("offers a click into each account named, only where it is offered itself", () => {
    const settings = { ...SECRET, ...TEST_SERVER, TEST_SIGN_IN_ACCOUNTS: "Admin,Player 1" };
    const names = (origin: string) => readyAccounts(offeredProviders([google, testProvider], settings, origin)).map(({ name }) => name);

    assert.deepEqual(names(LOCAL), ["Admin", "Player 1"]);
    assert.deepEqual(names(DEPLOYED), []);
  });

  test("signs in at its server's addresses", () => {
    const [offered] = offeredProviders([testProvider], { ...SECRET, ...TEST_SERVER }, LOCAL);
    assert.equal(offered?.setup.kind, "oauth");
    if (offered?.setup.kind !== "oauth") return;
    for (const address of [offered.setup.config.authorizationUrl, offered.setup.config.tokenUrl, offered.setup.config.userInfoUrl]) {
      assert.ok(address?.startsWith(TEST_SERVER.TEST_SIGN_IN_URL));
    }
  });
});
