import { ACCOUNT_PAGE_PATH, type AccountList, type AccountSummary } from "./accounts.ts";
import { escapeHtml, htmlPage } from "./htmlPage.ts";

const FORBIDDEN = 403;

/** The list of every account, for an admin: who, since when, and with which role. */
export function accountListPage(list: AccountList): Response {
  const shown = list.accounts.length < list.total ? `<p>The oldest ${list.accounts.length} of ${list.total} accounts.</p>` : `<p>${list.total} ${list.total === 1 ? "account" : "accounts"}.</p>`;
  return htmlPage(
    "Every account",
    `<h1>Every account</h1>
      ${shown}
      <div class="scroll">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr></thead>
          <tbody>
            ${list.accounts.map(accountRow).join("\n            ")}
          </tbody>
        </table>
      </div>
      <a class="button" href="${ACCOUNT_PAGE_PATH}">Back to my account</a>`,
  );
}

/** Only an admin sees the list: anyone else is told so. */
export function accountListRefused(): Response {
  return htmlPage(
    "Every account",
    `<h1>Every account</h1>
      <p>Only an admin can see every account.</p>
      <a class="button" href="${ACCOUNT_PAGE_PATH}">Back to my account</a>`,
    FORBIDDEN,
  );
}

function accountRow(account: AccountSummary): string {
  const joined = account.createdAt.slice(0, "yyyy-mm-dd".length);
  return `<tr><td>${escapeHtml(account.name)}</td><td>${escapeHtml(account.email)}</td><td>${escapeHtml(account.role ?? "")}</td><td>${escapeHtml(joined)}</td></tr>`;
}
