import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { accountPage } from "../../worker/auth/accountPage.ts";
import type { AccountNotice } from "../../worker/auth/accounts.ts";
import { github, google, testProvider } from "../../worker/auth/providers.ts";

const USER = { id: "user-1", name: "Ada", email: "ada@example.com" };
const signInLinks = (html: string) => [...html.matchAll(/href="(\/account\/sign-in\/[^"]*)"/g)].map((match) => match[1]);
const READY = ["Admin", "Player 1"].map((name) => ({ providerId: testProvider.id, name }));
/** What each of the page's sign-in links asks for. */
const wishesOf = (html: string) => signInLinks(html).map((link) => new URLSearchParams(link?.split("?")[1]?.replaceAll("&amp;", "&")));
/** The accounts that the page's sign-in links name, a link to a provider's own page as null. */
const accountsOf = (html: string) => wishesOf(html).map((wishes) => wishes.get("as"));

describe("account page", () => {
  test("signed out, links to signing in with each provider, in order", async () => {
    const html = await accountPage({ user: null, providers: [github, google], notice: null }).text();

    assert.deepEqual(signInLinks(html), ["/account/sign-in/github", "/account/sign-in/google"]);
    assert.ok(!html.includes('action="/account/sign-out"'));
  });

  test("signed in, offers signing out and no signing in", async () => {
    const html = await accountPage({ user: USER, providers: [google], notice: null }).text();

    assert.ok(html.includes('action="/account/sign-out"'));
    assert.deepEqual(signInLinks(html), []);
  });

  test("signed out, offers a click into each ready account in place of their provider's page", async () => {
    const html = await accountPage({ user: null, providers: [google, testProvider], readyAccounts: READY, notice: null }).text();

    assert.deepEqual(accountsOf(html), ["Admin", "Player 1", null]);
    assert.equal(signInLinks(html).at(-1), "/account/sign-in/google");
  });

  test("signed in, offers a click into each other ready account", async () => {
    const html = await accountPage({ user: { ...USER, name: "Admin" }, providers: [google, testProvider], readyAccounts: READY, notice: null }).text();

    assert.deepEqual(accountsOf(html), ["Player 1"]);
  });

  test("leads back to the app, whoever is signed in", async () => {
    for (const user of [USER, null]) {
      const html = await accountPage({ user, providers: [google], notice: null }).text();

      assert.ok(html.includes('href="/"'));
    }
  });

  test("whoever signs in again to delete their account comes back to the account page; anyone else goes on to the app", async () => {
    const pageAfterSignIn = async (notice: AccountNotice | null) => {
      const html = await accountPage({ user: null, providers: [google, testProvider], readyAccounts: READY, notice }).text();
      return new Set(wishesOf(html).map((wishes) => wishes.get("to")));
    };

    assert.deepEqual(await pageAfterSignIn("signInToDelete"), new Set(["/account"]));
    assert.deepEqual(await pageAfterSignIn(null), new Set([null]));
  });

  test("links an admin to every account, and no one else", async () => {
    const admin = await accountPage({ user: { ...USER, role: "admin" }, providers: [], notice: null }).text();
    const player = await accountPage({ user: { ...USER, role: "user" }, providers: [], notice: null }).text();
    const older = await accountPage({ user: USER, providers: [], notice: null }).text();

    assert.ok(admin.includes('href="/account/all"'));
    assert.ok(!player.includes('href="/account/all"'));
    assert.ok(!older.includes('href="/account/all"'));
  });

  test("shows a user's name as text, never as markup", async () => {
    const html = await accountPage({ user: { ...USER, name: '<img src=x onerror="alert(1)">' }, providers: [], notice: null }).text();

    assert.ok(!html.includes("<img"));
  });

  test("signed in, offers deleting the account", async () => {
    const signedIn = await accountPage({ user: USER, providers: [], notice: null }).text();
    const signedOut = await accountPage({ user: null, providers: [google], notice: null }).text();

    assert.ok(signedIn.includes('action="/account/delete"'));
    assert.ok(!signedOut.includes('action="/account/delete"'));
  });

  test("reports a failed sign-in, and deleting that needs a fresh one, as problems", async () => {
    const failed = await accountPage({ user: null, providers: [google], notice: "signInFailed" }).text();
    const signInToDelete = await accountPage({ user: null, providers: [google], notice: "signInToDelete" }).text();
    const fine = await accountPage({ user: null, providers: [google], notice: null }).text();

    assert.ok(failed.includes('role="alert"'));
    assert.ok(signInToDelete.includes('role="alert"'));
    assert.ok(!fine.includes('role="alert"'));
  });

  test("tells a deleted user it's done, not as a problem", async () => {
    const html = await accountPage({ user: null, providers: [google], notice: "deleted" }).text();

    assert.ok(html.includes('role="status"'));
    assert.ok(!html.includes('role="alert"'));
  });

  test("is an HTML page", () => {
    assert.match(accountPage({ user: null, providers: [], notice: null }).headers.get("content-type") ?? "", /^text\/html/);
  });
});
