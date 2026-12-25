import type { Kysely } from "kysely";
import { ADMIN_ROLE } from "./accounts.ts";

/** The columns of Better Auth's user table that roles use. */
type UserRoles = {
  readonly user: { readonly id: string; readonly email: string; role: string | null; readonly createdAt: string };
};

/**
 * Makes the oldest account admin when no account is, so the first person to sign in runs the app. The
 * accounts object runs it when it starts, for accounts made before roles existed, and after each new account.
 * Where admins are appointed, by their emails, it is them instead, whoever signed in before.
 */
export async function keepAnAdmin(db: Kysely<object>, appointed: readonly string[] = []): Promise<void> {
  const users = db.withTables<UserRoles>();
  if (appointed.length > 0) {
    await users.updateTable("user").set({ role: ADMIN_ROLE }).where("email", "in", appointed).execute();
    return;
  }
  const admin = await users.selectFrom("user").select("id").where("role", "=", ADMIN_ROLE).executeTakeFirst();
  if (admin !== undefined) return;
  const oldest = await users.selectFrom("user").select("id").orderBy("createdAt").limit(1).executeTakeFirst();
  if (oldest !== undefined) await users.updateTable("user").set({ role: ADMIN_ROLE }).where("id", "=", oldest.id).execute();
}
