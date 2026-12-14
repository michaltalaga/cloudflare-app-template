import type { WatchPaths } from "./settings.ts";

/** Whether Cloudflare would deploy for a change to this file, by its build watch path rules. */
export function triggersDeploy(path: string, watchPaths: WatchPaths): boolean {
  if (watchPaths.exclude.some((rule) => matchesRule(path, rule))) return false;
  return watchPaths.include.some((rule) => matchesRule(path, rule));
}

/** Cloudflare's rule syntax: a plain path, or a `*` at the start or end matching any characters. */
export function matchesRule(path: string, rule: string): boolean {
  if (rule === "*") return true;
  if (rule.startsWith("*")) return path.endsWith(rule.slice(1));
  if (rule.endsWith("*")) return path.startsWith(rule.slice(0, -1));
  return path === rule;
}
