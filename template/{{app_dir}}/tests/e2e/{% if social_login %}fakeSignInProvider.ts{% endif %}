// The accounts the browser tests sign in with, at a stand-in sign-in provider (infra/signIn/standInProvider.ts).
// playwright.config.ts starts it (`node tests/e2e/fakeSignInProvider.ts <port>`) and points the Worker's test provider at it.
import { fileURLToPath } from "node:url";
import { standInProvider } from "../../infra/signIn/standInProvider.ts";

/** The player the tests sign in. Being the first, their account is admin. */
export const TEST_PLAYER = { id: "test-player", name: "Test Player", email: "test-player@example.com", email_verified: true };
/** Another player, signed in only after the first, for what an account that isn't admin sees. */
export const SECOND_PLAYER = { id: "second-player", name: "Second Player", email: "second-player@example.com", email_verified: true };
/** A player who deletes their account, signed in only after the first, so never the admin. */
export const LEAVING_PLAYER = { id: "leaving-player", name: "Leaving Player", email: "leaving-player@example.com", email_verified: true };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  standInProvider([TEST_PLAYER, SECOND_PLAYER, LEAVING_PLAYER]).listen(Number(process.argv[2]), "127.0.0.1");
}
