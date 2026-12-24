// Composition root of the releases, which the workflow "Release" runs on the commit that is live, checked out with the
// whole history and every tag:
//   node infra/release/main.ts tag     prints the tag of its release, or nothing when nothing deployed changed since the last one
//   node infra/release/main.ts notes   prints that release's notes, in Markdown, written by Claude
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BUILDS_CONFIG_FILE, loadGitDeploySettings, WRANGLER_CONFIG_FILE } from "../cloudflare/loadSettings.ts";
import { triggersDeploy } from "../cloudflare/watchPaths.ts";
import { askClaude } from "./askClaude.ts";
import { gitHistory } from "./gitHistory.ts";
import { nextRelease } from "./nextRelease.ts";
import { releaseNotes } from "./releaseNotes.ts";

const APP_DIRECTORY = new URL("../../", import.meta.url);
const INSTRUCTIONS_FILE = "infra/release/release-notes.md";

const readAppFile = (file: string): string => readFileSync(new URL(file, APP_DIRECTORY), "utf8");
const { repository, trigger } = loadGitDeploySettings(readAppFile(WRANGLER_CONFIG_FILE), readAppFile(BUILDS_CONFIG_FILE));
const { version: appVersion } = JSON.parse(readAppFile("package.json")) as { version: string };
const deploys = (path: string): boolean => triggersDeploy(path, trigger.watchPaths);
const history = gitHistory(fileURLToPath(APP_DIRECTORY));
const release = nextRelease({ history, appVersion, deploys });

const command = process.argv[2];
switch (command) {
  case "tag":
    if (release) console.log(release.tag);
    break;
  case "notes":
    if (!release) throw new Error("Nothing deployed changed since the last release, so there is none to write notes for.");
    console.log(releaseNotes({
      history,
      release,
      deploys,
      instructions: readAppFile(INSTRUCTIONS_FILE),
      summarise: askClaude,
      repositoryUrl: `https://github.com/${repository.ownerName}/${repository.repoName}`,
    }));
    break;
  default:
    throw new Error("Say what to print: tag or notes.");
}
