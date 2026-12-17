// Run with: node --test ".github/actions/move-live/*.test.ts"
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  type Branches,
  changedLive,
  type Fetch,
  GitHubApiError,
  gitHubBranches,
  LIVE_BRANCH,
  LiveBusyError,
  LiveDivergedError,
  MAX_ATTEMPTS,
  Moved,
  moveLive,
  type Standing,
} from "./moveLive.ts";

const TESTED = "c0ffee";
const OLDER = "bada55";
const NEWER = "facade";

interface FakeBranchesOptions {
  /** live's tip; undefined when there is no live. */
  readonly live: string | undefined;
  /** How TESTED stands against each tip. */
  readonly standings?: Readonly<Record<string, Standing>>;
  /** The tips another run moves live to, one just before each change this run makes. */
  readonly racers?: string[];
}

type FakeBranches = Branches & { readonly changes: [string, string, string][]; readonly live: string | undefined };

/** Branches in memory. A change is refused, as GitHub does, when live moved since this run read it. */
function fakeBranches({ live, standings = {}, racers = [] }: FakeBranchesOptions): FakeBranches {
  const changes: [string, string, string][] = [];
  let tip = live;
  let lastRead: string | undefined;
  const race = () => {
    if (racers.length > 0) tip = racers.shift();
  };
  return {
    changes,
    get live() {
      return tip;
    },
    tip: async (name: string) => {
      assert.equal(name, LIVE_BRANCH);
      lastRead = tip;
      return tip;
    },
    compare: async (base: string, head: string) => {
      assert.equal(head, TESTED);
      const standing = standings[base];
      assert.ok(standing, `no standing against ${base}`);
      return standing;
    },
    create: async (name: string, commit: string) => {
      race();
      if (tip !== undefined) return false;
      tip = commit;
      changes.push(["create", name, commit]);
      return true;
    },
    fastForward: async (name: string, commit: string) => {
      race();
      if (tip !== lastRead) return false;
      tip = commit;
      changes.push(["fastForward", name, commit]);
      return true;
    },
  };
}

describe("moveLive", () => {
  test("creates live at the tested commit when there is no live yet", async () => {
    const branches = fakeBranches({ live: undefined });

    assert.equal(await moveLive(branches, TESTED), Moved.created);
    assert.deepEqual(branches.changes, [["create", LIVE_BRANCH, TESTED]]);
  });

  test("fast-forwards live to a newer tested commit", async () => {
    const branches = fakeBranches({ live: OLDER, standings: { [OLDER]: "ahead" } });

    assert.equal(await moveLive(branches, TESTED), Moved.forward);
    assert.deepEqual(branches.changes, [["fastForward", LIVE_BRANCH, TESTED]]);
  });

  test("leaves live alone when it is at the tested commit already", async () => {
    const branches = fakeBranches({ live: TESTED, standings: { [TESTED]: "identical" } });

    assert.equal(await moveLive(branches, TESTED), Moved.alreadyThere);
    assert.deepEqual(branches.changes, []);
  });

  test("never moves live back to an older tested commit", async () => {
    const branches = fakeBranches({ live: NEWER, standings: { [NEWER]: "behind" } });

    assert.equal(await moveLive(branches, TESTED), Moved.alreadyAhead);
    assert.deepEqual(branches.changes, []);
  });

  test("refuses to move live when it holds commits the tested commit doesn't", async () => {
    const branches = fakeBranches({ live: OLDER, standings: { [OLDER]: "diverged" } });

    await assert.rejects(moveLive(branches, TESTED), LiveDivergedError);
    assert.deepEqual(branches.changes, []);
  });

  test("keeps live where another run just moved it to a newer commit", async () => {
    const branches = fakeBranches({
      live: OLDER,
      standings: { [OLDER]: "ahead", [NEWER]: "behind" },
      racers: [NEWER],
    });

    assert.equal(await moveLive(branches, TESTED), Moved.alreadyAhead);
    assert.equal(branches.live, NEWER);
    assert.deepEqual(branches.changes, []);
  });

  test("still moves live forward when another run just moved it to an older commit", async () => {
    const branches = fakeBranches({
      live: OLDER,
      standings: { [OLDER]: "ahead", [NEWER]: "ahead" },
      racers: [NEWER],
    });

    assert.equal(await moveLive(branches, TESTED), Moved.forward);
    assert.equal(branches.live, TESTED);
  });

  test("moves live forward when another run created it just before", async () => {
    const branches = fakeBranches({ live: undefined, standings: { [OLDER]: "ahead" }, racers: [OLDER] });

    assert.equal(await moveLive(branches, TESTED), Moved.forward);
    assert.equal(branches.live, TESTED);
  });

  test("gives up when live keeps moving under it", async () => {
    const racers = Array.from({ length: MAX_ATTEMPTS }, (_, index) => `racer${index}`);
    const standings = Object.fromEntries([OLDER, ...racers].map((tip): [string, Standing] => [tip, "ahead"]));
    const branches = fakeBranches({ live: OLDER, standings, racers });

    await assert.rejects(moveLive(branches, TESTED), LiveBusyError);
    assert.deepEqual(branches.changes, []);
  });
});

describe("changedLive", () => {
  test("is true only when live was created or moved forward", () => {
    const changing = Object.values(Moved).filter(changedLive);

    assert.deepEqual(changing.toSorted(), [Moved.created, Moved.forward].toSorted());
  });
});

describe("gitHubBranches", () => {
  const API = "https://api.github.test";
  const REPOSITORY = "owner/repo";

  interface Answer {
    readonly status?: number;
    readonly body?: unknown;
  }

  interface SentRequest {
    readonly url: string;
    readonly method: string | undefined;
    readonly body: unknown;
    readonly auth: string | undefined;
  }

  /** A fetch that answers every request with the next of `answers`, and records the requests. */
  function fakeFetch(...answers: Answer[]): { fetch: Fetch; requests: SentRequest[] } {
    const requests: SentRequest[] = [];
    const fetch: Fetch = async (url, init) => {
      const headers = init.headers as Record<string, string>;
      const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
      requests.push({ url, method: init.method, body, auth: headers["Authorization"] });
      const { status = 200, body: answer = {} } = answers.shift() ?? {};
      return new Response(JSON.stringify(answer), { status });
    };
    return { fetch, requests };
  }

  const branchesOver = (fetch: Fetch): Branches =>
    gitHubBranches({ fetch, apiUrl: API, repository: REPOSITORY, token: "t" });

  test("reads a branch's tip, with the token", async () => {
    const { fetch, requests } = fakeFetch({ body: { object: { sha: OLDER } } });

    assert.equal(await branchesOver(fetch).tip("live"), OLDER);
    assert.deepEqual(requests, [
      { url: `${API}/repos/${REPOSITORY}/git/ref/heads/live`, method: "GET", body: undefined, auth: "Bearer t" },
    ]);
  });

  test("reads a missing branch as no tip", async () => {
    const { fetch } = fakeFetch({ status: 404 });

    assert.equal(await branchesOver(fetch).tip("live"), undefined);
  });

  test("creates a branch as a new ref", async () => {
    const { fetch, requests } = fakeFetch({ status: 201 });

    assert.equal(await branchesOver(fetch).create("live", TESTED), true);
    assert.equal(requests[0]?.method, "POST");
    assert.equal(requests[0]?.url, `${API}/repos/${REPOSITORY}/git/refs`);
    assert.deepEqual(requests[0]?.body, { ref: "refs/heads/live", sha: TESTED });
  });

  test("moves a branch without force", async () => {
    const { fetch, requests } = fakeFetch({});

    assert.equal(await branchesOver(fetch).fastForward("live", TESTED), true);
    assert.equal(requests[0]?.method, "PATCH");
    assert.equal(requests[0]?.url, `${API}/repos/${REPOSITORY}/git/refs/heads/live`);
    assert.deepEqual(requests[0]?.body, { sha: TESTED, force: false });
  });

  test("reports a change GitHub refuses as unprocessable, such as a move that isn't a fast-forward", async () => {
    const changes = [
      (branches: Branches) => branches.create("live", TESTED),
      (branches: Branches) => branches.fastForward("live", TESTED),
    ];
    for (const change of changes) {
      const { fetch } = fakeFetch({ status: 422 });

      assert.equal(await change(branchesOver(fetch)), false);
    }
  });

  test("tells where a commit stands against another", async () => {
    const { fetch, requests } = fakeFetch({ body: { status: "ahead" } });

    assert.equal(await branchesOver(fetch).compare(OLDER, TESTED), "ahead");
    assert.equal(requests[0]?.url, `${API}/repos/${REPOSITORY}/compare/${OLDER}...${TESTED}?per_page=1`);
  });

  test("fails on any other answer than success", async () => {
    const calls: ((branches: Branches) => Promise<unknown>)[] = [
      (branches) => branches.tip("live"),
      (branches) => branches.create("live", TESTED),
      (branches) => branches.fastForward("live", TESTED),
      (branches) => branches.compare(OLDER, TESTED),
    ];
    for (const call of calls) {
      const { fetch } = fakeFetch({ status: 500 });

      await assert.rejects(
        call(branchesOver(fetch)),
        (error) => error instanceof GitHubApiError && error.status === 500,
      );
    }
  });
});
