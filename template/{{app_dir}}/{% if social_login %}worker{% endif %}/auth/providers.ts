import { filledSetting, type SignInProvider } from "./signInProvider.ts";

/**
 * A provider Better Auth has built in. Its client ID and client secret are Worker secrets, named by the
 * prefix: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET for the prefix GOOGLE.
 */
function builtInProvider(id: string, label: string, settingsPrefix: string): SignInProvider {
  return {
    id,
    label,
    setUp(settings) {
      const clientId = filledSetting(settings, `${settingsPrefix}_CLIENT_ID`);
      const clientSecret = filledSetting(settings, `${settingsPrefix}_CLIENT_SECRET`);
      if (clientId === null || clientSecret === null) return null;
      return { kind: "built-in", clientId, clientSecret };
    },
  };
}

export const google = builtInProvider("google", "Google", "GOOGLE");
export const microsoft = builtInProvider("microsoft", "Microsoft", "MICROSOFT");
export const github = builtInProvider("github", "GitHub", "GITHUB");
export const discord = builtInProvider("discord", "Discord", "DISCORD");
export const facebook = builtInProvider("facebook", "Facebook", "FACEBOOK");

/** Hosts of an app running on the machine itself, as in the browser tests. */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
/** The client the test provider's server expects; it checks nothing, so these are not secrets. */
const TEST_CLIENT = { clientId: "test-client", clientSecret: "test-client-secret" };

/**
 * A stand-in provider for the browser tests and for an app run on a developer's own machine, at the OAuth server that
 * TEST_SIGN_IN_URL names (infra/signIn/standInProvider.ts). That server signs in whoever asks, so it is offered only to an
 * app on a local address, never to the deployed Worker. TEST_SIGN_IN_ACCOUNTS names, between commas, the accounts to offer
 * at a click, and TEST_SIGN_IN_ADMIN is the email of the one that is always an admin.
 */
export const testProvider: SignInProvider = {
  id: "test",
  label: "Test",
  setUp(settings, origin) {
    const serverUrl = filledSetting(settings, "TEST_SIGN_IN_URL");
    if (serverUrl === null || !LOCAL_HOSTS.has(new URL(origin).hostname)) return null;
    const admin = filledSetting(settings, "TEST_SIGN_IN_ADMIN");
    return {
      kind: "oauth",
      ...(admin === null ? {} : { admin }),
      accounts: filledSetting(settings, "TEST_SIGN_IN_ACCOUNTS")?.split(",") ?? [],
      config: {
        providerId: "test",
        ...TEST_CLIENT,
        authorizationUrl: `${serverUrl}/authorize`,
        tokenUrl: `${serverUrl}/token`,
        userInfoUrl: `${serverUrl}/userinfo`,
        scopes: ["profile", "email"],
      },
    };
  },
};
