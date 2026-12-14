// oxlint-disable typescript/no-floating-promises -- node:test awaits the tests it is given.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CloudflareApi, HttpMethod } from "../../infra/cloudflare/cloudflareApi.ts";
import {
  connectGitDeploy,
  MissingBuildTokenError,
  PLACEHOLDER_MODULE,
  PLACEHOLDER_MODULE_NAME,
  triggerBody,
} from "../../infra/cloudflare/connectGitDeploy.ts";
import type { GitDeploySettings } from "../../infra/cloudflare/settings.ts";

const SETTINGS: GitDeploySettings = {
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
};

interface Call {
  readonly method: HttpMethod;
  readonly path: string;
  readonly body?: unknown;
}

/** A CloudflareApi double: answers from a table of "METHOD path" keys and records every call. */
function fakeApi(answers: Record<string, unknown>): { api: CloudflareApi; calls: Call[] } {
  const calls: Call[] = [];
  const answer = <T>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body });
    const key = `${method} ${path}`;
    if (!(key in answers)) return Promise.reject(new Error(`unexpected ${key}`));
    return Promise.resolve(answers[key] as T);
  };
  return { api: { json: answer, form: answer }, calls };
}

const calledAs = (calls: readonly Call[]): string[] => calls.map((call) => `${call.method} ${call.path}`);
const ignoreLog = (): void => undefined;

const CONNECTION = { repo_connection_uuid: "conn" };
const BUILD_TOKENS = [
  { build_token_uuid: "other", build_token_name: "other-deploy" },
  { build_token_uuid: "token", build_token_name: "app-deploy" },
];
const TARGETS = { workerTag: "tag", repoConnectionUuid: "conn", buildTokenUuid: "token" };
const EXISTING_TRIGGER = { trigger_uuid: "trig", repo_connection: CONNECTION };

const TOKENS = "GET /accounts/acc/builds/tokens";
const SCRIPTS = "GET /accounts/acc/workers/scripts";
const UPLOAD = "PUT /accounts/acc/workers/scripts/app";
const CONNECT = "PUT /accounts/acc/builds/repos/connections";
const TRIGGERS = "GET /accounts/acc/builds/workers/tag/triggers";
const CREATE_TRIGGER = "POST /accounts/acc/builds/triggers";
const UPDATE_TRIGGER = "PATCH /accounts/acc/builds/triggers/trig";

/** An account where nothing of the app exists yet. */
const NEW_ACCOUNT = {
  [TOKENS]: BUILD_TOKENS,
  [SCRIPTS]: [{ id: "other", tag: "o" }],
  [UPLOAD]: { id: "app", tag: "tag" },
  [CONNECT]: CONNECTION,
  [TRIGGERS]: [],
  [CREATE_TRIGGER]: { trigger_uuid: "new" },
};

describe("connect git deploy", () => {
  test("creates the Worker, connects the repository, then creates the trigger", async () => {
    const { api, calls } = fakeApi(NEW_ACCOUNT);

    const result = await connectGitDeploy(api, SETTINGS, ignoreLog);

    assert.deepEqual(result, { workerTag: "tag", repoConnectionUuid: "conn", triggerUuid: "new" });
    assert.deepEqual(calledAs(calls), [TOKENS, SCRIPTS, UPLOAD, CONNECT, TRIGGERS, CREATE_TRIGGER]);
    assert.deepEqual(calls.find((call) => `${call.method} ${call.path}` === CONNECT)?.body, {
      provider_type: "github",
      provider_account_id: "1",
      provider_account_name: "owner",
      repo_id: "2",
      repo_name: "repo",
    });
    assert.deepEqual(calls.at(-1)?.body, triggerBody(SETTINGS.trigger, TARGETS));
  });

  test("uploads a placeholder module so a trigger can attach to the new Worker", async () => {
    const { api, calls } = fakeApi(NEW_ACCOUNT);

    await connectGitDeploy(api, SETTINGS, ignoreLog);

    const form = calls.find((call) => `${call.method} ${call.path}` === UPLOAD)?.body as FormData;
    const metadata = JSON.parse(await (form.get("metadata") as Blob).text());
    assert.deepEqual(metadata, { main_module: PLACEHOLDER_MODULE_NAME, compatibility_date: "2026-01-01" });
    assert.equal(await (form.get(PLACEHOLDER_MODULE_NAME) as Blob).text(), PLACEHOLDER_MODULE);
  });

  test("keeps an existing Worker and brings its trigger back to the settings", async () => {
    const { api, calls } = fakeApi({
      [TOKENS]: BUILD_TOKENS,
      [SCRIPTS]: [{ id: "app", tag: "tag" }],
      [CONNECT]: CONNECTION,
      [TRIGGERS]: [EXISTING_TRIGGER],
      [UPDATE_TRIGGER]: EXISTING_TRIGGER,
    });

    const result = await connectGitDeploy(api, SETTINGS, ignoreLog);

    assert.equal(result.triggerUuid, "trig");
    assert.deepEqual(calledAs(calls), [TOKENS, SCRIPTS, CONNECT, TRIGGERS, UPDATE_TRIGGER]);
    assert.deepEqual(calls.at(-1)?.body, triggerBody(SETTINGS.trigger, TARGETS));
  });

  test("reports each step it takes", async () => {
    const lines: string[] = [];

    await connectGitDeploy(fakeApi(NEW_ACCOUNT).api, SETTINGS, (line) => lines.push(line));

    assert.equal(lines.length, 3);
  });

  test("changes nothing without the named build token", async () => {
    const { api, calls } = fakeApi({ [TOKENS]: [BUILD_TOKENS[0]] });

    await assert.rejects(connectGitDeploy(api, SETTINGS, ignoreLog), MissingBuildTokenError);
    assert.deepEqual(calledAs(calls), [TOKENS]);
  });

  test("describes the trigger in the API's terms", () => {
    assert.deepEqual(triggerBody(SETTINGS.trigger, TARGETS), {
      external_script_id: "tag",
      repo_connection_uuid: "conn",
      build_token_uuid: "token",
      trigger_name: "Deploy live",
      build_command: "",
      deploy_command: "npm run deploy",
      root_directory: "/app",
      branch_includes: ["live"],
      branch_excludes: [],
      path_includes: ["app/*"],
      path_excludes: ["app/tests/*"],
      build_caching_enabled: true,
    });
  });
});
