import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import type { Summarise } from "./releaseNotes.ts";

/** The longest Claude may take over a release's notes. */
const TIMEOUT_MS = 5 * 60 * 1000;

/** Claude Code couldn't be started, or failed; the message says why. */
export class NoAnswerError extends Error {}

/** Claude Code with no tools, in a folder with no project in it: it reads the commits it is given and answers, nothing more. */
export const askClaude: Summarise = (instructions, commits) => {
  const args = ["--print", "--output-format", "json", "--tools", "", "--no-session-persistence", "--system-prompt", instructions];
  const { error, stdout } = spawnSync("claude", args, { input: commits, cwd: tmpdir(), encoding: "utf8", timeout: TIMEOUT_MS });
  try {
    if (error) throw new NoAnswerError(error.message);
    return readAnswer(stdout);
  } catch (failure) {
    if (!(failure instanceof NoAnswerError)) throw failure;
    // A warning on the page of the GitHub Actions run.
    console.error(`::warning::Claude didn't write the release notes, so they only link to the commits: ${failure.message.replaceAll("\n", " ")}`);
    return undefined;
  }
};

/** The text of the reply that Claude Code prints as JSON, also when it fails. */
export function readAnswer(output: string): string {
  const { is_error: failed, result } = parseReply(output);
  const text = typeof result === "string" ? result.trim() : "";
  if (failed !== false || text === "") throw new NoAnswerError(text || "it said nothing.");
  return text;
}

function parseReply(output: string): { readonly is_error?: unknown; readonly result?: unknown } {
  try {
    const reply: unknown = JSON.parse(output);
    if (typeof reply === "object" && reply !== null) return reply;
  } catch {
    // Not JSON: no reply, as below.
  }
  throw new NoAnswerError("it gave no reply.");
}
