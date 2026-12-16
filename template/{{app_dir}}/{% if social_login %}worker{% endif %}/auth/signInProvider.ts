import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth";

/** The Worker's vars and secrets, by name. */
export type WorkerSettings = Readonly<Record<string, unknown>>;

/** How Better Auth signs in with a provider: as one of the providers it has built in, or as any OAuth server. */
export type ProviderSetup =
  | { readonly kind: "built-in"; readonly clientId: string; readonly clientSecret: string }
  | { readonly kind: "oauth"; readonly config: GenericOAuthConfig };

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

/** A setting's value, or null when it is missing or empty. */
export function filledSetting(settings: WorkerSettings, name: string): string | null {
  const value = settings[name];
  return typeof value === "string" && value !== "" ? value : null;
}
