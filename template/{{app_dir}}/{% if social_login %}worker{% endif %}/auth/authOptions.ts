import type { BetterAuthOptions } from "better-auth";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import type { Kysely } from "kysely";
import { AUTH_PATH } from "./accounts.ts";
import type { OfferedProvider } from "./signInProvider.ts";

/** Where Cloudflare puts the address of the user's browser. Better Auth limits sign-in attempts by it. */
const CLIENT_ADDRESS_HEADER = "cf-connecting-ip";

/**
 * Better Auth's settings for the app at one origin, with its accounts in the given database. Better Auth
 * runs no transactions here: the Durable Object's database can't run Kysely's, and the object handles one
 * request at a time anyway.
 */
export function authOptions(db: Kysely<object>, secret: string, origin: string, offered: readonly OfferedProvider[]): BetterAuthOptions {
  const socialProviders = Object.fromEntries(offered.flatMap(({ provider, setup }) => setup.kind === "built-in" ? [[provider.id, { clientId: setup.clientId, clientSecret: setup.clientSecret }]] : []));
  const oauthServers = offered.flatMap(({ setup }) => setup.kind === "oauth" ? [setup.config] : []);
  return {
    baseURL: origin,
    basePath: AUTH_PATH,
    secret,
    database: { db, type: "sqlite" },
    socialProviders,
    plugins: oauthServers.length > 0 ? [genericOAuth({ config: oauthServers })] : [],
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] } },
  };
}
