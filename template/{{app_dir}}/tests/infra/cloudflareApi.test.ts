// oxlint-disable typescript/no-floating-promises -- node:test awaits the tests it is given.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CloudflareApiError, createFetchCloudflareApi, type Fetch } from "../../infra/cloudflare/cloudflareApi.ts";

const BASE = "https://api.test/v4";

interface SentRequest {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fetch that answers every request with `envelope` and records what was sent. */
function fakeFetch(envelope: unknown): { fetch: Fetch; sent: SentRequest[] } {
  const sent: SentRequest[] = [];
  const fetch: Fetch = async (url, init) => {
    sent.push({ url, init });
    return new Response(JSON.stringify(envelope));
  };
  return { fetch, sent };
}

const ok = (result: unknown) => ({ success: true, errors: [], result });

describe("fetch Cloudflare API", () => {
  test("sends JSON with the token and returns the result", async () => {
    const { fetch, sent } = fakeFetch(ok({ id: "x" }));
    const api = createFetchCloudflareApi(fetch, "secret", BASE);

    const result = await api.json("PUT", "/things", { name: "a" });

    assert.deepEqual(result, { id: "x" });
    assert.equal(sent[0]?.url, `${BASE}/things`);
    assert.equal(sent[0]?.init.method, "PUT");
    assert.deepEqual(sent[0]?.init.headers, { Authorization: "Bearer secret", "Content-Type": "application/json" });
    assert.deepEqual(JSON.parse(sent[0]?.init.body as string), { name: "a" });
  });

  test("sends no body when there is none", async () => {
    const { fetch, sent } = fakeFetch(ok([]));

    await createFetchCloudflareApi(fetch, "secret", BASE).json("GET", "/things");

    assert.equal(sent[0]?.init.body, undefined);
  });

  test("sends a form as it is, leaving its content type to fetch", async () => {
    const { fetch, sent } = fakeFetch(ok({ tag: "t" }));
    const form = new FormData();

    const result = await createFetchCloudflareApi(fetch, "secret", BASE).form("PUT", "/scripts/a", form);

    assert.deepEqual(result, { tag: "t" });
    assert.equal(sent[0]?.init.body, form);
    assert.deepEqual(sent[0]?.init.headers, { Authorization: "Bearer secret" });
  });

  test("fails with Cloudflare's reasons when the call is refused", async () => {
    const reasons = [
      { code: 10000, message: "Authentication error" },
      { code: 7003, message: "No route" },
    ];
    const { fetch } = fakeFetch({ success: false, errors: reasons, result: null });

    await assert.rejects(
      createFetchCloudflareApi(fetch, "secret", BASE).json("GET", "/things"),
      (error) =>
        error instanceof CloudflareApiError && error.reasons.map((reason) => reason.code).join() === "10000,7003",
    );
  });

  test("calls the real Cloudflare API by default", async () => {
    const { fetch, sent } = fakeFetch(ok(null));

    await createFetchCloudflareApi(fetch, "secret").json("GET", "/accounts");

    assert.equal(sent[0]?.url, "https://api.cloudflare.com/client/v4/accounts");
  });
});
