/** What a Cloudflare Workers Builds trigger runs, and when. */
export interface TriggerSettings {
  readonly name: string;
  readonly branch: string;
  readonly rootDirectory: string;
  readonly buildCommand: string;
  readonly deployCommand: string;
  readonly buildCachingEnabled: boolean;
  /** Build watch paths, from the repository root. A push deploys only if it changes a file that matches an include and no exclude. */
  readonly watchPaths: WatchPaths;
}

/** Cloudflare build watch paths. A `*` at the start or end of a rule matches any characters. */
export interface WatchPaths {
  readonly include: readonly string[];
  readonly exclude: readonly string[];
}

/** The GitHub repository Cloudflare builds from. */
export interface RepositorySettings {
  readonly ownerId: string;
  readonly ownerName: string;
  readonly repoId: string;
  readonly repoName: string;
}

/** Everything the git deploy setup needs to know: the account and Worker from wrangler.jsonc, the rest from wrangler.builds.jsonc. */
export interface GitDeploySettings {
  readonly accountId: string;
  readonly workerName: string;
  readonly compatibilityDate: string;
  readonly repository: RepositorySettings;
  /** The name of a build token already on the account: Cloudflare deploys with it. */
  readonly buildTokenName: string;
  readonly trigger: TriggerSettings;
}
