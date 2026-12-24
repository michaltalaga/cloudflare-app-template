import { execFileSync } from "node:child_process";
import type { History } from "./history.ts";

/** Room for git's answers. */
const MAX_OUTPUT_BYTES = 1 << 28;

/** The history of the repository that `directory` is in. It needs every commit and tag, but no file's content. */
export function gitHistory(directory: string): History {
  const git = (...args: string[]): string => execFileSync("git", args, { cwd: directory, encoding: "utf8", maxBuffer: MAX_OUTPUT_BYTES });

  return {
    head: () => git("rev-parse", "HEAD").trim(),
    tags: () =>
      parts(git("for-each-ref", "refs/tags", "--format=%(refname:strip=2) %(objectname) %(*objectname)"), "\n").map((line) => {
        // An annotated tag is an object of its own, which then names its commit.
        const [name = "", object = "", taggedCommit] = line.split(" ");
        return { name, commit: taggedCommit || object };
      }),
    changedFiles: (from, to) => parts(git("diff", "--name-only", "--no-renames", "--no-relative", "-z", from, to), "\0"),
    commits: (after, to) =>
      parts(git("rev-list", "--reverse", "--no-merges", `${after}..${to}`), "\n").map((hash) => ({
        author: git("show", "--no-patch", "--format=%an", hash).trim(),
        message: git("show", "--no-patch", "--format=%B", hash).trim(),
        files: parts(git("diff-tree", "--no-commit-id", "--name-only", "--no-renames", "--no-relative", "-r", "-z", hash), "\0"),
      })),
  };
}

function parts(output: string, separator: string): string[] {
  return output.split(separator).filter((part) => part !== "");
}
