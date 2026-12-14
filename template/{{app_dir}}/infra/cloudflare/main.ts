// Composition root of the git deploy setup. `npm run deploy` runs it after wrangler deploy; it applies
// wrangler.builds.jsonc. Run it alone to set up the first deploy or to repair the trigger. To apply the
// settings of another Worker in the repository, give that Worker's folder as the argument.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createFetchCloudflareApi } from "./cloudflareApi.ts";
import { connectGitDeploy } from "./connectGitDeploy.ts";
import { BUILDS_CONFIG_FILE, loadGitDeploySettings, WRANGLER_CONFIG_FILE } from "./loadSettings.ts";

const OWN_APP_DIRECTORY = new URL("../../", import.meta.url);

const appFolder = process.argv[2];
const appDirectory = appFolder ? pathToFileURL(`${resolve(appFolder)}/`) : OWN_APP_DIRECTORY;

const token = process.env["CLOUDFLARE_API_TOKEN"];
if (!token) {
  console.error("Set CLOUDFLARE_API_TOKEN (any value where a proxy adds the real token).");
  process.exit(1);
}

const readConfig = (file: string): string => readFileSync(new URL(file, appDirectory), "utf8");
const settings = loadGitDeploySettings(readConfig(WRANGLER_CONFIG_FILE), readConfig(BUILDS_CONFIG_FILE));
const api = createFetchCloudflareApi((url, init) => fetch(url, init), token);
const result = await connectGitDeploy(api, settings, (line) => console.log(line));
console.log(JSON.stringify(result));
