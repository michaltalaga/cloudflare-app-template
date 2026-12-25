// The Worker: sign-in and the account page, then the app's files. The app's own routes go here too. This
// file is the project's: template updates leave it alone (worker/auth/ is the template's).
import { accountListPage, accountListRefused } from "./auth/accountListPage.ts";
import { accountPage } from "./auth/accountPage.ts";
import { ACCOUNT_LIST_PATH, ACCOUNT_PAGE_PATH, accountNoticeOf, type AccountsNamespace, forwardToAccounts, isAccountsPath, listAccounts, readSignedInUser } from "./auth/accounts.ts";
import { accountsObject } from "./auth/accountsObject.ts";
import { discord, facebook, github, google, microsoft, testProvider } from "./auth/providers.ts";
import { offeredProviders, readyAccounts, type WorkerSettings } from "./auth/signInProvider.ts";

/** The ways to sign in, in the order of their buttons. Each is offered once the Worker has its settings. */
const SIGN_IN_PROVIDERS = [google, microsoft, github, discord, facebook, testProvider];

/** Keeps every account and session. wrangler.jsonc binds it as ACCOUNTS. */
export const AccountsObject = accountsObject(SIGN_IN_PROVIDERS);

type Env = WorkerSettings & {
  readonly ACCOUNTS: AccountsNamespace;
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === ACCOUNT_PAGE_PATH) {
      const offered = offeredProviders(SIGN_IN_PROVIDERS, env, url.origin);
      return accountPage({
        user: await readSignedInUser(request, env.ACCOUNTS),
        providers: offered.map(({ provider }) => provider),
        readyAccounts: readyAccounts(offered),
        notice: accountNoticeOf(url.searchParams),
      });
    }
    if (url.pathname === ACCOUNT_LIST_PATH) {
      const list = await listAccounts(request, env.ACCOUNTS);
      return list === null ? accountListRefused() : accountListPage(list);
    }
    if (isAccountsPath(url.pathname)) return forwardToAccounts(request, env.ACCOUNTS);
    return env.ASSETS.fetch(request);
  },
};
