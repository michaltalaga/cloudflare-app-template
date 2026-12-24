/** A tag and the commit it points at. */
export interface Tag {
  readonly name: string;
  readonly commit: string;
}

export interface Commit {
  readonly author: string;
  readonly message: string;
}

/** What the releases are worked out from: the repository's commits and tags. */
export interface History {
  /** The commit to release. */
  head(): string;
  tags(): readonly Tag[];
  /** The files that differ between two commits, from the repository's root. */
  changedFiles(from: string, to: string): readonly string[];
  /** The commits after one up to another, oldest first, merges left out. */
  commits(after: string, to: string): readonly (Commit & { readonly files: readonly string[] })[];
}
