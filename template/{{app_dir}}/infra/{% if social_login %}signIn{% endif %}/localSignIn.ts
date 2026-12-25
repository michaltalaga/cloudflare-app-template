// Signing in to the app on a developer's own machine: a few accounts, each a click away on the account page, with no provider to
// register with. The server that runs the app locally starts this beside it and gives the Worker the settings. The deployed Worker
// has none of it: no such settings, and no server that signs anyone in (.claude/rules/social-login.md).
import type { AddressInfo } from "node:net";
import { type StandInAccount, standInProvider } from "./standInProvider.ts";

/** Only this machine reaches it. */
const OWN_ADDRESS = "127.0.0.1";
/** Any port that is free. */
const FREE_PORT = 0;
/** Signs the sessions of an app run locally. It guards nothing: the deployed Worker has a secret of its own. */
const LOCAL_SECRET = "own-machine-only-not-the-deployed-secret";

/** The stand-in provider running for an app on this machine. */
export interface LocalSignIn {
  /** What the Worker needs to offer the accounts. */
  readonly settings: Readonly<Record<string, string>>;
  readonly stop: () => void;
}

/** Starts signing in to an admin's account and to the players' accounts, by their names. */
export async function startLocalSignIn(adminName: string, playerNames: readonly string[]): Promise<LocalSignIn> {
  const admin = accountNamed(adminName);
  const server = standInProvider([admin, ...playerNames.map(accountNamed)]);
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(FREE_PORT, OWN_ADDRESS, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    settings: { BETTER_AUTH_SECRET: LOCAL_SECRET, TEST_SIGN_IN_URL: `http://${OWN_ADDRESS}:${port}`, TEST_SIGN_IN_ACCOUNTS: [adminName, ...playerNames].join(","), TEST_SIGN_IN_ADMIN: admin.email },
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

/** The same name is the same account each time the app is started. */
function accountNamed(name: string): StandInAccount {
  const id = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  return { id, name, email: `${id}@example.com`, email_verified: true };
}
