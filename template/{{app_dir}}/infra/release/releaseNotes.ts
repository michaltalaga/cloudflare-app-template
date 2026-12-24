// The notes of a release: what changed for the app's users since the release before, told from the messages of the commits
// that changed what is deployed.
import type { Commit, History } from "./history.ts";
import type { NextRelease } from "./nextRelease.ts";

/** Tells what commits changed, the way the instructions ask; undefined when it couldn't. */
export type Summarise = (instructions: string, commits: string) => string | undefined;

export const FIRST_RELEASE = "- The first release.";
export const ONLY_DEPENDENCIES = "- Nothing you would notice: only the packages it is built with were updated.";

/** Dependabot only updates packages, which the notes leave out. */
const DEPENDABOT = /^dependabot\b/;

export interface ReleaseNotesOptions {
  readonly history: History;
  readonly release: NextRelease;
  /** Whether a change to this file deploys the app. */
  readonly deploys: (path: string) => boolean;
  readonly instructions: string;
  readonly summarise: Summarise;
  /** The repository's page. */
  readonly repositoryUrl: string;
}

/** The notes, in Markdown. Where the summary fails they are the link to the commits alone: a release never waits on its notes. */
export function releaseNotes({ history, release, deploys, instructions, summarise, repositoryUrl }: ReleaseNotesOptions): string {
  const { tag, commit, previous } = release;
  if (!previous) return FIRST_RELEASE;
  const commits = history.commits(previous.commit, commit).filter(({ author, files }) => !DEPENDABOT.test(author) && files.some(deploys));
  const summary = commits.length === 0 ? ONLY_DEPENDENCIES : summarise(instructions, listed(tag, commits));
  const link = `**All changes:** ${repositoryUrl}/compare/${previous.name}...${tag}`;
  return summary ? `${summary}\n\n${link}` : link;
}

function listed(tag: string, commits: readonly Commit[]): string {
  return [`Release: ${tag}`, "Commits, oldest first:", ...commits.map(({ message }) => `---\n${message}`)].join("\n\n");
}
