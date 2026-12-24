// The releases (infra/release): which one a commit is, and what its notes are made of.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { NoAnswerError, readAnswer } from "../../infra/release/askClaude.ts";
import { gitHistory } from "../../infra/release/gitHistory.ts";
import type { Commit, History, Tag } from "../../infra/release/history.ts";
import { type NextRelease, nextRelease, VersionError } from "../../infra/release/nextRelease.ts";
import { FIRST_RELEASE, ONLY_DEPENDENCIES, releaseNotes, type Summarise } from "../../infra/release/releaseNotes.ts";

const HEAD = "head";
const APP_FILE = "app/src/main.ts";
const deploys = (path: string): boolean => path.startsWith("app/");

interface FakeHistoryOptions {
  readonly tags?: readonly Tag[];
  /** The files changed since the last release. */
  readonly changed?: readonly string[];
  readonly commits?: readonly (Commit & { readonly files: readonly string[] })[];
}

function fakeHistory({ tags = [], changed = [APP_FILE], commits = [] }: FakeHistoryOptions): History {
  return { head: () => HEAD, tags: () => tags, changedFiles: () => changed, commits: () => commits };
}

const tag = (name: string, commit = name): Tag => ({ name, commit });
const commit = (message: string, files: readonly string[] = [APP_FILE], author = "Someone") => ({ author, message, files });

describe("the next release", () => {
  const next = (options: FakeHistoryOptions, appVersion = "0.1.0") => nextRelease({ history: fakeHistory(options), appVersion, deploys });

  test("is the app's own version when there is none yet", () => {
    assert.deepEqual(next({}), { tag: "v0.1.0", commit: HEAD, previous: undefined });
  });

  test("counts on from the newest release, not the last tag listed", () => {
    const release = next({ tags: [tag("v0.1.9"), tag("v0.1.10"), tag("v0.1.2")] });

    assert.equal(release?.tag, "v0.1.11");
    assert.equal(release?.previous?.name, "v0.1.10");
  });

  test("starts at 0 again once the app's version is raised", () => {
    assert.equal(next({ tags: [tag("v0.1.7")] }, "0.2.0")?.tag, "v0.2.0");
    assert.equal(next({ tags: [tag("v0.9.7")] }, "1.0.0")?.tag, "v1.0.0");
  });

  test("is none when nothing deployed changed since the last one", () => {
    assert.equal(next({ tags: [tag("v0.1.0")], changed: ["docs/memory.md"] }), undefined);
  });

  test("is the one already made of the commit, such as when a failed run is started again", () => {
    const release = next({ tags: [tag("v0.1.0"), tag("v0.1.1", HEAD)] });

    assert.equal(release?.tag, "v0.1.1");
    assert.equal(release?.previous?.name, "v0.1.0");
  });

  test("passes over tags that are no releases", () => {
    assert.equal(next({ tags: [tag("v0.1.0"), tag("nightly"), tag("v2"), tag("client-v3.0.0")] })?.tag, "v0.1.1");
  });

  test("is refused when the app's version is older than what is released, or no version", () => {
    assert.throws(() => next({ tags: [tag("v0.2.0")] }, "0.1.0"), VersionError);
    assert.throws(() => next({}, "soon"), VersionError);
  });
});

describe("the notes of a release", () => {
  const SUMMARY = "- The camp has a gate.";
  const second: NextRelease = { tag: "v0.1.1", commit: HEAD, previous: tag("v0.1.0") };

  /** The notes, and what the summariser was given each time it was asked. */
  function notes(commits: FakeHistoryOptions["commits"], answer: string | undefined = SUMMARY, release = second) {
    const asked: string[] = [];
    const summarise: Summarise = (_instructions, text) => {
      asked.push(text);
      return answer;
    };
    const text = releaseNotes({ history: fakeHistory({ commits }), release, deploys, instructions: "Tell.", summarise, repositoryUrl: "https://example.com/repo" });
    return { text, asked };
  }

  test("are the summary of its commits, oldest first, then the link to them", () => {
    const { text, asked } = notes([commit("First"), commit("Second")]);

    assert.ok(text.startsWith(SUMMARY));
    assert.ok(text.endsWith("https://example.com/repo/compare/v0.1.0...v0.1.1"));
    assert.equal(asked.length, 1);
    assert.ok(asked[0]!.indexOf("First") < asked[0]!.indexOf("Second"));
  });

  test("leave out commits that changed nothing deployed, and Dependabot's", () => {
    const { asked } = notes([commit("Seen"), commit("Tidied the docs", ["docs/memory.md"]), commit("Bumped", [APP_FILE], "dependabot[bot]")]);

    assert.ok(asked[0]!.includes("Seen"));
    assert.ok(!asked[0]!.includes("Tidied"));
    assert.ok(!asked[0]!.includes("Bumped"));
  });

  test("ask for no summary when only packages were updated", () => {
    const { text, asked } = notes([commit("Bumped", [APP_FILE], "dependabot[bot]")]);

    assert.ok(text.startsWith(ONLY_DEPENDENCIES));
    assert.equal(asked.length, 0);
  });

  test("are the link alone when the summary fails", () => {
    const history = fakeHistory({ commits: [commit("First")] });
    const text = releaseNotes({ history, release: second, deploys, instructions: "Tell.", summarise: () => undefined, repositoryUrl: "https://example.com/repo" });

    assert.ok(text.includes("https://example.com/repo/compare/"));
    assert.equal(text.split("\n").length, 1);
  });

  test("ask for no summary of the first release", () => {
    const { text, asked } = notes([commit("First")], SUMMARY, { ...second, previous: undefined });

    assert.equal(text, FIRST_RELEASE);
    assert.equal(asked.length, 0);
  });
});

describe("Claude's reply", () => {
  test("is its text", () => {
    assert.equal(readAnswer(JSON.stringify({ is_error: false, result: " - A gate.\n" })), "- A gate.");
  });

  for (const [what, output] of [
    ["reports an error", JSON.stringify({ is_error: true, result: "Not signed in" })],
    ["says nothing", JSON.stringify({ is_error: false, result: " " })],
    ["holds no text", JSON.stringify({ is_error: false })],
    ["is no reply", "null"],
    ["isn't JSON", "Killed"],
    ["is empty", ""],
  ] as const) {
    test(`is no answer when it ${what}`, () => {
      assert.throws(() => readAnswer(output), NoAnswerError);
    });
  }
});

describe("git's history", () => {
  const directory = mkdtempSync(join(tmpdir(), "history-"));
  after(() => rmSync(directory, { recursive: true }));

  const unsigned = ["-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"];
  // The environment, as it wins over git's settings.
  const identity = { GIT_AUTHOR_NAME: "Someone", GIT_AUTHOR_EMAIL: "someone@example.com", GIT_COMMITTER_NAME: "Someone", GIT_COMMITTER_EMAIL: "someone@example.com" };
  const git = (...args: string[]): string => execFileSync("git", [...unsigned, ...args], { cwd: directory, encoding: "utf8", env: { ...process.env, ...identity } }).trim();
  const commitFile = (file: string, message: string): string => {
    writeFileSync(join(directory, file), message);
    git("add", "--all");
    git("commit", "--quiet", "--no-verify", "-m", message);
    return git("rev-parse", "HEAD");
  };

  git("init", "--quiet");
  const first = commitFile("one.txt", "One");
  git("tag", "v0.1.0");
  const second = commitFile("two file.txt", "Two\n\nWhy it was made.");
  git("tag", "-a", "v0.1.1", "-m", "An annotated tag");
  const third = commitFile("three.txt", "Three");
  const history = gitHistory(directory);

  test("reads the head and the commit of each tag, annotated ones too", () => {
    assert.equal(history.head(), third);
    assert.deepEqual(history.tags(), [{ name: "v0.1.0", commit: first }, { name: "v0.1.1", commit: second }]);
  });

  test("reads the files changed between two commits", () => {
    assert.deepEqual(history.changedFiles(first, third).toSorted(), ["three.txt", "two file.txt"]);
  });

  test("reads the commits after one, oldest first, with their files", () => {
    assert.deepEqual(history.commits(first, third), [
      { author: "Someone", message: "Two\n\nWhy it was made.", files: ["two file.txt"] },
      { author: "Someone", message: "Three", files: ["three.txt"] },
    ]);
  });
});
