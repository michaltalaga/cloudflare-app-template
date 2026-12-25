import type { BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins/admin";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import type { Kysely } from "kysely";
import { ADMIN_ROLE, AUTH_PATH } from "./accounts.ts";
import { keepAnAdmin } from "./roles.ts";
import type { OfferedProvider } from "./signInProvider.ts";

/** Where Cloudflare puts the address of the user's browser. Better Auth limits sign-in attempts by it. */
const CLIENT_ADDRESS_HEADER = "cf-connecting-ip";

/**
 * Better Auth's settings for the app at one origin, with its accounts in the given database. Better Auth
 * runs no transactions here: the Durable Object's database can't run Kysely's, and the object handles one
 * request at a time anyway. Accounts have roles, and an admin may list and manage the others. A user may
 * delete their own account; when that leaves no admin, the oldest account becomes it.
 */
export function authOptions(db: Kysely<object>, secret: string, origin: string, offered: readonly OfferedProvider[]): BetterAuthOptions {
  const socialProviders = Object.fromEntries(offered.flatMap(({ provider, setup }) => setup.kind === "built-in" ? [[provider.id, { clientId: setup.clientId, clientSecret: setup.clientSecret }]] : []));
  const oauthServers = offered.flatMap(({ setup }) => setup.kind === "oauth" ? [setup.config] : []);
  const appointed = offered.flatMap(({ setup }) => setup.kind === "oauth" && setup.admin !== undefined ? [setup.admin] : []);
  return {
    baseURL: origin,
    basePath: AUTH_PATH,
    secret,
    database: { db, type: "sqlite" },
    socialProviders,
    user: { deleteUser: { enabled: true, afterDelete: () => keepAnAdmin(db, appointed) } },
    plugins: [admin({ adminRoles: [ADMIN_ROLE] }), ...(oauthServers.length > 0 ? [genericOAuth({ config: oauthServers })] : [])],
    databaseHooks: { user: { create: { after: () => keepAnAdmin(db, appointed) } } },
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] } },
  };
}
