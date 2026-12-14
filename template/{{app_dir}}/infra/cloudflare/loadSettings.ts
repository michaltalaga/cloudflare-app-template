import { parse, printParseErrorCode, type ParseError } from "jsonc-parser";
import type { GitDeploySettings, RepositorySettings, TriggerSettings, WatchPaths } from "./settings.ts";

export const WRANGLER_CONFIG_FILE = "wrangler.jsonc";
export const BUILDS_CONFIG_FILE = "wrangler.builds.jsonc";

/** A config file that can't be read as settings. The message names the file and the field. */
export class ConfigError extends Error {}

/** One object of a config file, named by where it sits so that errors can point at it. */
interface Section {
  readonly where: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

/** The git deploy settings: the account and Worker from wrangler.jsonc, the rest from wrangler.builds.jsonc. */
export function loadGitDeploySettings(wranglerSource: string, buildsSource: string): GitDeploySettings {
  const wrangler = parseConfig(wranglerSource, WRANGLER_CONFIG_FILE);
  const builds = parseConfig(buildsSource, BUILDS_CONFIG_FILE);
  return {
    accountId: text(wrangler, "account_id"),
    workerName: text(wrangler, "name"),
    compatibilityDate: text(wrangler, "compatibility_date"),
    repository: readRepository(child(builds, "repository")),
    buildTokenName: text(builds, "build_token_name"),
    trigger: readTrigger(child(builds, "trigger")),
  };
}

function readRepository(section: Section): RepositorySettings {
  return {
    ownerId: text(section, "owner_id"),
    ownerName: text(section, "owner_name"),
    repoId: text(section, "repo_id"),
    repoName: text(section, "repo_name"),
  };
}

function readTrigger(section: Section): TriggerSettings {
  return {
    name: text(section, "name"),
    branch: text(section, "branch"),
    rootDirectory: text(section, "root_directory"),
    buildCommand: text(section, "build_command"),
    deployCommand: text(section, "deploy_command"),
    buildCachingEnabled: flag(section, "build_caching"),
    watchPaths: readWatchPaths(child(section, "watch_paths")),
  };
}

function readWatchPaths(section: Section): WatchPaths {
  return { include: texts(section, "include"), exclude: texts(section, "exclude") };
}

/** Parses JSON with comments and trailing commas, as wrangler does. */
function parseConfig(source: string, file: string): Section {
  const errors: ParseError[] = [];
  const value: unknown = parse(source, errors, { allowTrailingComma: true });
  const [first] = errors;
  if (first) throw new ConfigError(`${file}: ${printParseErrorCode(first.error)} at character ${first.offset}.`);
  return asSection(value, file);
}

function child(parent: Section, key: string): Section {
  return asSection(parent.fields[key], `${parent.where} › ${key}`);
}

function asSection(value: unknown, where: string): Section {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ConfigError(`${where} must be an object.`);
  }
  return { where, fields: value as Record<string, unknown> };
}

function text(section: Section, key: string): string {
  const value = section.fields[key];
  if (typeof value !== "string") throw new ConfigError(`${section.where} › ${key} must be text.`);
  return value;
}

function flag(section: Section, key: string): boolean {
  const value = section.fields[key];
  if (typeof value !== "boolean") throw new ConfigError(`${section.where} › ${key} must be true or false.`);
  return value;
}

function texts(section: Section, key: string): string[] {
  const value = section.fields[key];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new ConfigError(`${section.where} › ${key} must be a list of text.`);
  }
  return value;
}
