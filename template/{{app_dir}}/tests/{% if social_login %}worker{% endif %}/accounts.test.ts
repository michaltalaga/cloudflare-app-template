import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { accountNoticeOf, accountPageTelling, type AccountNotice, type AccountsNamespace, isAccountsPath, isAdmin, listAccounts, readSignedInUser } from "../../worker/auth/accounts.ts";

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
    ["/account/delete", true],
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

describe("account page notices", () => {
  for (const notice of ["signInFailed", "deleted", "signInToDelete"] as const satisfies readonly AccountNotice[]) {
    test(`the account page's address tells it ${notice}`, () => {
      const address = new URL(accountPageTelling(notice), APP);

      assert.equal(address.pathname, "/account");
      assert.equal(accountNoticeOf(address.searchParams), notice);
    });
  }

  test("a failed sign-in is read from Better Auth's own error address", () => {
    assert.equal(accountNoticeOf(new URLSearchParams("error=access_denied")), "signInFailed");
  });

  test("a plain account page address tells nothing", () => {
    assert.equal(accountNoticeOf(new URLSearchParams()), null);
  });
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

describe("admin role", () => {
  test("belongs to a user whose roles include admin, and to no one else", () => {
    assert.equal(isAdmin({ ...USER, role: "admin" }), true);
    assert.equal(isAdmin({ ...USER, role: "user,admin" }), true);
    assert.equal(isAdmin({ ...USER, role: "user" }), false);
    assert.equal(isAdmin({ ...USER, role: null }), false);
    assert.equal(isAdmin(USER), false);
    assert.equal(isAdmin(null), false);
  });
});

describe("account list", () => {
  const LISTED = { ...USER, role: "admin", createdAt: "2026-01-02T03:04:05.000Z" };

  test("asks Better Auth's admin list with the request's cookies, oldest first", async () => {
    const { accounts, asked } = fakeAccounts(() => Response.json({ users: [LISTED], total: 1 }));

    const list = await listAccounts(new Request(`${APP}/account/all`, { headers: { cookie: "session=abc" } }), accounts);

    assert.deepEqual(list, { accounts: [LISTED], total: 1 });
    const url = new URL(asked[0]?.url ?? "");
    assert.equal(url.pathname, "/api/auth/admin/list-users");
    assert.equal(url.searchParams.get("sortBy"), "createdAt");
    assert.equal(asked[0]?.headers.get("cookie"), "session=abc");
  });

  test("is refused when Better Auth refuses, as it does for anyone but an admin", async () => {
    const { accounts } = fakeAccounts(() => new Response(null, { status: 403 }));

    assert.equal(await listAccounts(new Request(`${APP}/account/all`, { headers: { cookie: "session=abc" } }), accounts), null);
  });

  test("is refused without cookies, without asking the accounts object", async () => {
    const { accounts, asked } = fakeAccounts(() => Response.json({ users: [LISTED], total: 1 }));

    assert.equal(await listAccounts(new Request(`${APP}/account/all`), accounts), null);
    assert.equal(asked.length, 0);
  });
});
