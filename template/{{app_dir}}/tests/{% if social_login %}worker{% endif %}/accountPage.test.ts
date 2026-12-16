import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { accountPage } from "../../worker/auth/accountPage.ts";
import { github, google } from "../../worker/auth/providers.ts";

const USER = { id: "user-1", name: "Ada", email: "ada@example.com" };
const signInLinks = (html: string) => [...html.matchAll(/href="(\/account\/sign-in\/[^"]*)"/g)].map((match) => match[1]);

describe("account page", () => {
  test("signed out, links to signing in with each provider, in order", async () => {
    const html = await accountPage({ user: null, providers: [github, google], signInFailed: false }).text();

    assert.deepEqual(signInLinks(html), ["/account/sign-in/github", "/account/sign-in/google"]);
    assert.ok(!html.includes('action="/account/sign-out"'));
  });

  test("signed in, offers signing out and no signing in", async () => {
    const html = await accountPage({ user: USER, providers: [google], signInFailed: false }).text();

    assert.ok(html.includes('action="/account/sign-out"'));
    assert.deepEqual(signInLinks(html), []);
  });

  test("links an admin to every account, and no one else", async () => {
    const admin = await accountPage({ user: { ...USER, role: "admin" }, providers: [], signInFailed: false }).text();
    const player = await accountPage({ user: { ...USER, role: "user" }, providers: [], signInFailed: false }).text();
    const older = await accountPage({ user: USER, providers: [], signInFailed: false }).text();

    assert.ok(admin.includes('href="/account/all"'));
    assert.ok(!player.includes('href="/account/all"'));
    assert.ok(!older.includes('href="/account/all"'));
  });

  test("shows a user's name as text, never as markup", async () => {
    const html = await accountPage({ user: { ...USER, name: '<img src=x onerror="alert(1)">' }, providers: [], signInFailed: false }).text();

    assert.ok(!html.includes("<img"));
  });

  test("says when signing in failed", async () => {
    const failed = await accountPage({ user: null, providers: [google], signInFailed: true }).text();
    const fine = await accountPage({ user: null, providers: [google], signInFailed: false }).text();

    assert.ok(failed.includes('role="alert"'));
    assert.ok(!fine.includes('role="alert"'));
  });

  test("is an HTML page", () => {
    assert.match(accountPage({ user: null, providers: [], signInFailed: false }).headers.get("content-type") ?? "", /^text\/html/);
  });
});
