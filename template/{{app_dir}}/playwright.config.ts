import { defineConfig, devices } from "@playwright/test";

/** Where `wrangler dev` serves the app for the tests. */
const PORT = 8788;
const BASE_URL = `http://127.0.0.1:${PORT}`;
/** How long the server may take to start, including the app's build. */
const SERVER_START_TIMEOUT_MS = 120_000;
/** Pixels a screenshot may differ by: absorbs anti-aliasing between browser builds, never a moved or changed element. */
const MAX_DIFF_PIXELS = 100;
const ON_CI = Boolean(process.env["CI"]);

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: "list",
  // Outside CI, a missing screenshot baseline is written (look at it before committing it). CI never
  // writes one, so a baseline that wasn't committed fails CI.
  updateSnapshots: ON_CI ? "none" : "missing",
  expect: { toHaveScreenshot: { maxDiffPixels: MAX_DIFF_PIXELS } },
  use: {
    baseURL: BASE_URL,
    trace: "off",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        // A Chromium of the machine's own, where Playwright's isn't installed (a Claude cloud session).
        launchOptions: { executablePath: process.env["CHROMIUM_PATH"] || undefined },
      },
    },
  ],
  // The app as Cloudflare runs it: wrangler builds it (if wrangler.jsonc has a build command) and serves
  // the Worker and its assets locally.
  webServer: {
    command: `npx wrangler dev --ip 127.0.0.1 --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !ON_CI,
    timeout: SERVER_START_TIMEOUT_MS,
  },
});
