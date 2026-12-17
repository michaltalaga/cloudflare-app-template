// Moves the branch live forward to a commit that passed CI. Cloudflare deploys live, so only tested
// commits reach users. Forwards only and never by force: an older commit, checked later, leaves a newer
// one live. Runs for several commits can overlap; each re-reads live when another moved it meanwhile.
// Tests: node --test ".github/actions/move-live/*.test.ts"
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LIVE_BRANCH = "live";
/** How often a move is tried when another run moves live at the same moment. */
export const MAX_ATTEMPTS = 3;

/** What moveLive did to live. */
export const Moved = {
  created: "created",
  forward: "forward",
  alreadyThere: "alreadyThere",
  alreadyAhead: "alreadyAhead",
} as const;
export type Moved = (typeof Moved)[keyof typeof Moved];

/** Whether live now points somewhere new, which those who follow a deploy are told of. */
export function changedLive(moved: Moved): boolean {
  return moved === Moved.created || moved === Moved.forward;
}

/** live holds commits that the tested commit doesn't, so moving it would drop them. */
export class LiveDivergedError extends Error {}

/** Other runs kept moving live, so this one gave up. */
export class LiveBusyError extends Error {}

/** A GitHub API call that failed. */
export class GitHubApiError extends Error {
  readonly status: number;

  constructor(method: string, path: string, status: number) {
    super(`${method} ${path} failed with HTTP ${status}.`);
    this.status = status;
  }
}

/** Where a commit stands against another. */
export type Standing = "ahead" | "behind" | "identical" | "diverged";

/** The branches of one repository. */
export interface Branches {
  /** The commit a branch points at; undefined if there is no such branch. */
  tip(name: string): Promise<string | undefined>;
  /** False if the branch exists already. */
  create(name: string, commit: string): Promise<boolean>;
  /** False if it isn't a fast-forward from where the branch is now. */
  fastForward(name: string, commit: string): Promise<boolean>;
  /** Where head stands against base. */
  compare(base: string, head: string): Promise<Standing>;
}

/** Moves live to `commit` when that is forwards, and creates live when there is none. */
export async function moveLive(branches: Branches, commit: string): Promise<Moved> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const moved = await tryMove(branches, commit);
    if (moved !== undefined) return moved;
  }
  throw new LiveBusyError(`${LIVE_BRANCH} kept moving while ${commit} was checked against it.`);
}

/** One try; undefined when live moved between reading it and moving it. */
async function tryMove(branches: Branches, commit: string): Promise<Moved | undefined> {
  const tip = await branches.tip(LIVE_BRANCH);
  if (tip === undefined) return (await branches.create(LIVE_BRANCH, commit)) ? Moved.created : undefined;
  const standing = await branches.compare(tip, commit);
  switch (standing) {
    case "ahead":
      return (await branches.fastForward(LIVE_BRANCH, commit)) ? Moved.forward : undefined;
    case "identical":
      return Moved.alreadyThere;
    case "behind":
      return Moved.alreadyAhead;
    default:
      throw new LiveDivergedError(
        `${LIVE_BRANCH} holds commits that ${commit} doesn't, so it was not moved. Bring them into main, or move ${LIVE_BRANCH} back by hand.`,
      );
  }
}

const NOT_FOUND = 404;
/** GitHub's answer when a new branch exists already, or a move isn't a fast-forward. */
const UNPROCESSABLE = 422;

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface GitHubBranchesOptions {
  readonly fetch: Fetch;
  readonly apiUrl: string;
  /** owner/name */
  readonly repository: string;
  readonly token: string;
}

/** Branches over GitHub's REST API. */
export function gitHubBranches({ fetch, apiUrl, repository, token }: GitHubBranchesOptions): Branches {
  function send(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(`${apiUrl}/repos/${repository}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function read<T>(path: string): Promise<T> {
    const response = await send("GET", path);
    if (!response.ok) throw new GitHubApiError("GET", path, response.status);
    return (await response.json()) as T;
  }

  /** Sends a change; false when GitHub refuses it as unprocessable. */
  async function change(method: string, path: string, body: unknown): Promise<boolean> {
    const response = await send(method, path, body);
    if (response.status === UNPROCESSABLE) return false;
    if (!response.ok) throw new GitHubApiError(method, path, response.status);
    return true;
  }

  return {
    async tip(name) {
      const path = `/git/ref/heads/${name}`;
      const response = await send("GET", path);
      if (response.status === NOT_FOUND) return undefined;
      if (!response.ok) throw new GitHubApiError("GET", path, response.status);
      return ((await response.json()) as { object: { sha: string } }).object.sha;
    },
    create: (name, commit) => change("POST", "/git/refs", { ref: `refs/heads/${name}`, sha: commit }),
    fastForward: (name, commit) => change("PATCH", `/git/refs/heads/${name}`, { sha: commit, force: false }),
    async compare(base, head) {
      return (await read<{ status: Standing }>(`/compare/${base}...${head}?per_page=1`)).status;
    },
  };
}

const REPORTS: Record<Moved, (commit: string) => string> = {
  [Moved.created]: (commit) => `${LIVE_BRANCH} is new, at ${commit}.`,
  [Moved.forward]: (commit) => `${LIVE_BRANCH} moved forward to ${commit}.`,
  [Moved.alreadyThere]: (commit) => `${LIVE_BRANCH} is at ${commit} already.`,
  [Moved.alreadyAhead]: (commit) => `${LIVE_BRANCH} holds ${commit} already, and newer commits.`,
};

/** Reads a variable the action must set. */
function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

/** Composition root, run by the action with GitHub Actions' environment. */
async function main(env: NodeJS.ProcessEnv): Promise<void> {
  const commit = required(env, "COMMIT");
  const branches = gitHubBranches({
    fetch,
    apiUrl: required(env, "GITHUB_API_URL"),
    repository: required(env, "GITHUB_REPOSITORY"),
    token: required(env, "GH_TOKEN"),
  });
  try {
    const moved = await moveLive(branches, commit);
    const report = REPORTS[moved](commit);
    console.log(report);
    if (env["GITHUB_STEP_SUMMARY"]) appendFileSync(env["GITHUB_STEP_SUMMARY"], `${report}\n`);
    if (env["GITHUB_OUTPUT"]) appendFileSync(env["GITHUB_OUTPUT"], `changed=${changedLive(moved)}\n`);
  } catch (error) {
    if (!(error instanceof LiveDivergedError || error instanceof LiveBusyError)) throw error;
    console.log(`::error::${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.env);
