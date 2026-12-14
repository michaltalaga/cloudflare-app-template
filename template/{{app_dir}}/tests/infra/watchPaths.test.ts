// oxlint-disable typescript/no-floating-promises -- node:test awaits the tests it is given.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { matchesRule, triggersDeploy } from "../../infra/cloudflare/watchPaths.ts";

describe("watch path rules", () => {
  for (const [path, rule, expected] of [
    ["app/src/a.ts", "*", true],
    ["app/src/a.ts", "app/*", true],
    ["docs/a.md", "app/*", false],
    ["docs/a.md", "*.md", true],
    ["docs/a.ts", "*.md", false],
    ["app/index.html", "app/index.html", true],
    ["app/index.htm", "app/index.html", false],
  ] as const) {
    test(`${path} against ${rule} matches: ${expected}`, () => {
      assert.equal(matchesRule(path, rule), expected);
    });
  }
});

describe("triggers deploy", () => {
  const watchPaths = { include: ["app/*"], exclude: ["app/tests/*"] };

  test("deploys for a file an include matches", () => {
    assert.equal(triggersDeploy("app/src/a.ts", watchPaths), true);
  });

  test("skips a file no include matches", () => {
    assert.equal(triggersDeploy("docs/a.md", watchPaths), false);
  });

  test("skips a file an exclude matches, even when an include matches it too", () => {
    assert.equal(triggersDeploy("app/tests/a.test.ts", watchPaths), false);
  });
});
