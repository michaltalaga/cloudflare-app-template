import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth";

/** The Worker's vars and secrets, by name. */
export type WorkerSettings = Readonly<Record<string, unknown>>;

/** How Better Auth signs in with a provider: as one of the providers it has built in, or as any OAuth server. */
export type ProviderSetup =
  | { readonly kind: "built-in"; readonly clientId: string; readonly clientSecret: string }
  | {
    readonly kind: "oauth";
    readonly config: GenericOAuthConfig;
    /** The accounts one click signs into, by the names the provider knows them by; none where the provider asks the user. */
    readonly accounts?: readonly string[];
    /** The email of an account of its own that is always an admin, whoever signed in before it. */
    readonly admin?: string;
  };

/** A way to sign in. It is offered only where the Worker has its settings. */
export interface SignInProvider {
  /** Its name in the sign-in link and in the callback address registered with the provider. */
  readonly id: string;
  /** Its name on the sign-in button. */
  readonly label: string;
  /** Its setup for the app at this origin, or null when the settings lack something it needs. */
  setUp(settings: WorkerSettings, origin: string): ProviderSetup | null;
}

/** A provider with the setup it has here. */
export interface OfferedProvider {
  readonly provider: SignInProvider;
  readonly setup: ProviderSetup;
}

/** An account that one click signs into. */
export interface ReadyAccount {
  readonly providerId: string;
  /** The name its provider knows it by. */
  readonly name: string;
}

/** The secret Better Auth signs sessions with. Without it, no provider is offered. */
export function signInSecret(settings: WorkerSettings): string | null {
  return filledSetting(settings, "BETTER_AUTH_SECRET");
}

/** The providers that can sign users in here, in the order given. */
export function offeredProviders(providers: readonly SignInProvider[], settings: WorkerSettings, origin: string): OfferedProvider[] {
  if (signInSecret(settings) === null) return [];
  return providers.flatMap((provider) => {
    const setup = provider.setUp(settings, origin);
    return setup === null ? [] : [{ provider, setup }];
  });
}

/** The accounts one click signs into, at any of these providers. */
export function readyAccounts(offered: readonly OfferedProvider[]): ReadyAccount[] {
  return offered.flatMap(({ provider, setup }) => setup.kind === "oauth" ? (setup.accounts ?? []).map((name) => ({ providerId: provider.id, name })) : []);
}

/** A setting's value, or null when it is missing or empty. */
export function filledSetting(settings: WorkerSettings, name: string): string | null {
  const value = settings[name];
  return typeof value === "string" && value !== "" ? value : null;
}
