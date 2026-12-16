import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type AccountsNamespace, isAccountsPath, readSignedInUser } from "../../worker/auth/accounts.ts";

const APP = "https://app.example.com";
const USER = { id: "user-1", name: "Ada", email: "ada@example.com" };

/** An accounts Durable Object that answers every request with the given response, and keeps what it was asked. */
function fakeAccounts(answer: () => Response): { accounts: AccountsNamespace; asked: Request[] } {
  const asked: Request[] = [];
  const accounts: AccountsNamespace = {
    getByName: () => ({
      fetch: (request) => {
        asked.push(request);
        return Promise.resolve(answer());
      },
    }),
  };
  return { accounts, asked };
}

describe("accounts paths", () => {
  for (const [path, expected] of [
    ["/api/auth/callback/google", true],
    ["/api/auth/get-session", true],
    ["/account/sign-in/google", true],
    ["/account/sign-out", true],
    ["/account", false],
    ["/", false],
    ["/api/authors", false],
    ["/account/settings", false],
  ] as const) {
    test(`${path} goes to the accounts object: ${expected}`, () => {
      assert.equal(isAccountsPath(path), expected);
    });
  }
});

describe("signed-in user", () => {
  test("is read from the session that the request's cookies name", async () => {
    const { accounts, asked } = fakeAccounts(() => Response.json({ session: {}, user: USER }));

    const user = await readSignedInUser(new Request(`${APP}/account`, { headers: { cookie: "session=abc" } }), accounts);

    assert.deepEqual(user, USER);
    assert.equal(asked.length, 1);
    assert.equal(asked[0]?.headers.get("cookie"), "session=abc");
    assert.equal(new URL(asked[0]?.url ?? "").origin, APP);
  });

  test("is no one when the request has no cookies, without asking the accounts object", async () => {
    const { accounts, asked } = fakeAccounts(() => Response.json({ session: {}, user: USER }));

    assert.equal(await readSignedInUser(new Request(`${APP}/account`), accounts), null);
    assert.equal(asked.length, 0);
  });

  test("is no one when there is no session", async () => {
    const { accounts } = fakeAccounts(() => Response.json(null));

    assert.equal(await readSignedInUser(new Request(`${APP}/account`, { headers: { cookie: "session=old" } }), accounts), null);
  });

  test("is no one when the accounts object refuses", async () => {
    const { accounts } = fakeAccounts(() => new Response(null, { status: 503 }));

    assert.equal(await readSignedInUser(new Request(`${APP}/account`, { headers: { cookie: "session=abc" } }), accounts), null);
  });
});
