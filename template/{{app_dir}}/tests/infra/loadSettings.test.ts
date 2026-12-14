// oxlint-disable typescript/no-floating-promises -- node:test awaits the tests it is given.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ConfigError, loadGitDeploySettings } from "../../infra/cloudflare/loadSettings.ts";

const WRANGLER = `// The Worker.
{
  "name": "app",
  "account_id": "acc",
  "compatibility_date": "2026-01-01",
}`;

const TRIGGER = {
  name: "Deploy live",
  branch: "live",
  root_directory: "/app",
  build_command: "",
  deploy_command: "npm run deploy",
  build_caching: true,
  watch_paths: { include: ["app/*"], exclude: ["app/tests/*"] },
};

const BUILDS = {
  repository: { owner_id: "1", owner_name: "owner", repo_id: "2", repo_name: "repo" },
  build_token_name: "app-deploy",
  trigger: TRIGGER,
};

const buildsWith = (changes: Record<string, unknown>): string => JSON.stringify({ ...BUILDS, ...changes });
const triggerWith = (changes: Record<string, unknown>): string => buildsWith({ trigger: { ...TRIGGER, ...changes } });

describe("load git deploy settings", () => {
  test("takes the account and Worker from wrangler.jsonc and the rest from wrangler.builds.jsonc", () => {
    const builds = `/* Builds. */ ${JSON.stringify(BUILDS)}`;

    assert.deepEqual(loadGitDeploySettings(WRANGLER, builds), {
      accountId: "acc",
      workerName: "app",
      compatibilityDate: "2026-01-01",
      repository: { ownerId: "1", ownerName: "owner", repoId: "2", repoName: "repo" },
      buildTokenName: "app-deploy",
      trigger: {
        name: "Deploy live",
        branch: "live",
        rootDirectory: "/app",
        buildCommand: "",
        deployCommand: "npm run deploy",
        buildCachingEnabled: true,
        watchPaths: { include: ["app/*"], exclude: ["app/tests/*"] },
      },
    });
  });

  test("refuses a file that isn't JSON with comments", () => {
    assert.throws(() => loadGitDeploySettings(WRANGLER, '{ "build_token_name" "x" }'), ConfigError);
  });

  for (const [what, wrangler] of [
    ["a list", "[]"],
    ["a missing field", '{ "name": "app", "compatibility_date": "2026-01-01" }'],
    ["a field of the wrong type", '{ "name": 1, "account_id": "acc", "compatibility_date": "2026-01-01" }'],
  ] as const) {
    test(`refuses wrangler.jsonc with ${what}`, () => {
      assert.throws(() => loadGitDeploySettings(wrangler, JSON.stringify(BUILDS)), ConfigError);
    });
  }

  for (const [what, builds] of [
    ["no repository", buildsWith({ repository: null })],
    ["no build token name", buildsWith({ build_token_name: undefined })],
    ["build caching that isn't true or false", triggerWith({ build_caching: "yes" })],
    ["an include that isn't a list", triggerWith({ watch_paths: { include: "app/*", exclude: [] } })],
    ["an exclude that isn't all text", triggerWith({ watch_paths: { include: [], exclude: [1] } })],
  ] as const) {
    test(`refuses wrangler.builds.jsonc with ${what}`, () => {
      assert.throws(() => loadGitDeploySettings(WRANGLER, builds), ConfigError);
    });
  }
});
