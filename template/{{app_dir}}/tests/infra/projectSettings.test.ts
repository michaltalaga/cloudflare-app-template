// oxlint-disable typescript/no-floating-promises -- node:test awaits the tests it is given.
// Checks this project's own Cloudflare settings: the wiring that makes a tested commit deploy.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BUILDS_CONFIG_FILE,
  loadGitDeploySettings,
  WRANGLER_CONFIG_FILE,
} from "../../infra/cloudflare/loadSettings.ts";
import { triggersDeploy } from "../../infra/cloudflare/watchPaths.ts";

/** The branch that CI moves to each commit that passes, and that Cloudflare deploys. */
const LIVE_BRANCH = "live";

const APP_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const APP = basename(APP_PATH);
const readAppFile = (file: string): string => readFileSync(resolve(APP_PATH, file), "utf8");
const SETTINGS = loadGitDeploySettings(readAppFile(WRANGLER_CONFIG_FILE), readAppFile(BUILDS_CONFIG_FILE));

describe("this project's Cloudflare settings", () => {
  test("build the app's folder from the branch that only tested commits reach", () => {
    assert.equal(SETTINGS.trigger.branch, LIVE_BRANCH);
    assert.equal(SETTINGS.trigger.rootDirectory, `/${APP}`);
  });

  test("deploy with the package's deploy script, which runs wrangler and then applies these settings", () => {
    const manifest = JSON.parse(readAppFile("package.json"));

    assert.equal(SETTINGS.trigger.deployCommand, "npm run deploy");
    assert.match(manifest.scripts.deploy, /^wrangler deploy && .*node infra\/cloudflare\/main\.ts$/);
  });

  for (const path of [
    `${APP}/public/index.html`,
    `${APP}/src/main.ts`,
    `${APP}/package.json`,
    `${APP}/package-lock.json`,
    `${APP}/wrangler.jsonc`,
    `${APP}/wrangler.builds.jsonc`,
  ]) {
    test(`deploy when ${path} changes`, () => {
      assert.equal(triggersDeploy(path, SETTINGS.trigger.watchPaths), true);
    });
  }

  for (const path of [
    "README.md",
    "CLAUDE.md",
    "docs/memory.md",
    ".claude/rules/cloudflare.md",
    ".github/workflows/ci.yml",
    `${APP}/tests/e2e/home.spec.ts`,
    `${APP}/infra/cloudflare/main.ts`,
    `${APP}/playwright.config.ts`,
    `${APP}/.oxlintrc.json`,
    `${APP}/.husky/pre-commit`,
  ]) {
    test(`skip the deploy when only ${path} changes`, () => {
      assert.equal(triggersDeploy(path, SETTINGS.trigger.watchPaths), false);
    });
  }
});
