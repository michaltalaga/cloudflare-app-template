// Composition root of the git deploy setup. `npm run deploy` runs it after wrangler deploy; it applies
// wrangler.builds.jsonc. Run it alone to set up the first deploy or to repair the trigger.
import { readFileSync } from "node:fs";
import { createFetchCloudflareApi } from "./cloudflareApi.ts";
import { connectGitDeploy } from "./connectGitDeploy.ts";
import { BUILDS_CONFIG_FILE, loadGitDeploySettings, WRANGLER_CONFIG_FILE } from "./loadSettings.ts";

const APP_DIRECTORY = new URL("../../", import.meta.url);

const token = process.env["CLOUDFLARE_API_TOKEN"];
if (!token) {
  console.error("Set CLOUDFLARE_API_TOKEN (any value where a proxy adds the real token).");
  process.exit(1);
}

const readConfig = (file: string): string => readFileSync(new URL(file, APP_DIRECTORY), "utf8");
const settings = loadGitDeploySettings(readConfig(WRANGLER_CONFIG_FILE), readConfig(BUILDS_CONFIG_FILE));
const api = createFetchCloudflareApi((url, init) => fetch(url, init), token);
const result = await connectGitDeploy(api, settings, (line) => console.log(line));
console.log(JSON.stringify(result));
