// Which release a commit is. Releases are the tags v1.2.3: the first two numbers come from the version in the app's
// package.json, raised by hand, and the third counts the releases that have them.
import type { History, Tag } from "./history.ts";

type Version = readonly [major: number, minor: number, patch: number];

interface Release extends Tag {
  readonly version: Version;
}

export interface NextRelease {
  readonly tag: string;
  readonly commit: string;
  /** The release before it; undefined for the first. */
  readonly previous: Tag | undefined;
}

/** The app's version can't be read, or is older than what is released already. */
export class VersionError extends Error {}

export interface NextReleaseOptions {
  readonly history: History;
  /** The version in the app's package.json. */
  readonly appVersion: string;
  /** Whether a change to this file deploys the app. */
  readonly deploys: (path: string) => boolean;
}

/** The release that the history's head is, or is to become; undefined when nothing deployed changed since the last one. */
export function nextRelease({ history, appVersion, deploys }: NextReleaseOptions): NextRelease | undefined {
  const commit = history.head();
  const releases = releasesOf(history.tags());
  const made = releases.findIndex((release) => release.commit === commit);
  if (made >= 0) return { tag: releases[made]!.name, commit, previous: releases[made - 1] };

  const previous = releases.at(-1);
  if (previous && !history.changedFiles(previous.commit, commit).some(deploys)) return undefined;
  return { tag: `v${nextVersion(appVersion, previous?.version).join(".")}`, commit, previous };
}

/** The releases among the tags, oldest first. */
function releasesOf(tags: readonly Tag[]): Release[] {
  return tags
    .flatMap((tag) => {
      const version = tag.name.startsWith("v") ? readVersion(tag.name.slice(1)) : undefined;
      return version ? [{ ...tag, version }] : [];
    })
    .toSorted((a, b) => compareVersions(a.version, b.version));
}

function nextVersion(appVersion: string, last: Version | undefined): Version {
  const version = readVersion(appVersion);
  if (!version) throw new VersionError(`package.json's version must be three numbers, such as 0.1.0, not "${appVersion}".`);
  const [major, minor] = version;
  if (!last || compareVersions([major, minor, 0], [last[0], last[1], 0]) > 0) return [major, minor, 0];
  if (major === last[0] && minor === last[1]) return [major, minor, last[2] + 1];
  throw new VersionError(`package.json says ${appVersion}, but ${last.join(".")} is released already.`);
}

function readVersion(text: string): Version | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
}

function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
