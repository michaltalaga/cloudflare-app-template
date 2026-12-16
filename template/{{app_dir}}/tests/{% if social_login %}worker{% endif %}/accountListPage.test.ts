import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { accountListPage, accountListRefused } from "../../worker/auth/accountListPage.ts";

const ADA = { id: "user-1", name: "Ada", email: "ada@example.com", role: "admin", createdAt: "2026-01-02T03:04:05.000Z" };
const BOB = { id: "user-2", name: "Bob", email: "bob@example.com", role: "user", createdAt: "2026-02-03T04:05:06.000Z" };
const rows = (html: string) => [...html.matchAll(/<tr><td>([^<]*)<\/td>/g)].map((match) => match[1]);

describe("account list page", () => {
  test("shows every account in the order given", async () => {
    const html = await accountListPage({ accounts: [ADA, BOB], total: 2 }).text();

    assert.deepEqual(rows(html), ["Ada", "Bob"]);
  });

  test("says when it shows only part of the accounts", async () => {
    const part = await accountListPage({ accounts: [ADA], total: 2 }).text();
    const whole = await accountListPage({ accounts: [ADA, BOB], total: 2 }).text();

    assert.notEqual(part.match(/<p>[^<]*<\/p>/)?.[0], whole.match(/<p>[^<]*<\/p>/)?.[0]);
  });

  test("shows names and emails as text, never as markup", async () => {
    const html = await accountListPage({ accounts: [{ ...BOB, name: "<script>x</script>", email: '"><img src=x>' }], total: 1 }).text();

    assert.ok(!html.includes("<script>x"));
    assert.ok(!html.includes("<img"));
  });

  test("refuses anyone but an admin with 403", () => {
    assert.equal(accountListRefused().status, 403);
  });
});
