#!/usr/bin/env bash
# Renders a project from project-template, layers this template on top with project-template's answers,
# and checks the result: of project-template's files only the app's package.json changes, and it keeps
# everything project-template put in it; there is no JavaScript file; the workflows are valid and call
# the shared ones correctly; the hook tests and `npm run check` pass (lint, types, infra tests, browser
# tests with a screenshot); a release is made only of a deployed change; a visible change fails the screenshot; and an update of this template leaves
# the files the project owns alone. SOCIAL_LOGIN=true renders the project with that option on.
# Needs node, npm, git and uv. Set PROJECT_TEMPLATE to use a local project-template. In a Claude cloud
# session, set CHROMIUM_PATH (see template/.claude/rules/cloudflare.md.jinja); otherwise Playwright's
# Chromium is installed.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BASE_TEMPLATE=${PROJECT_TEMPLATE:-gh:michaltalaga/project-template}
SOCIAL_LOGIN=${SOCIAL_LOGIN:-false}
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
TEMPLATE="$WORK/template"
PROJECT="$WORK/project"
APP="$PROJECT/app"
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

step() { printf '\n== %s\n' "$1"; }
commit_all() { git -C "$1" add --all && git -C "$1" commit --quiet --no-verify --allow-empty -m "$2"; }
# The files the project owns after the first copy, as copier.yml excludes them on update, and their sources
# in template/{{app_dir}}/.
OWNED=(app/package.json app/wrangler.jsonc app/public/index.html app/tests/e2e/home.spec.ts)
OWNED_SOURCES=(package.json.jinja wrangler.jsonc.jinja public/index.html.jinja tests/e2e/home.spec.ts)
# Files the template keeps, whose changes an update brings, and their sources.
KEPT=(app/playwright.config.ts)
KEPT_SOURCES=(playwright.config.ts.jinja)
# With social login, the app has a domain too: wrangler dev then gives the Worker that domain as its address
# unless told not to, and sign-in must still work in the tests.
EXTRA_ANSWERS=()
if [ "$SOCIAL_LOGIN" = true ]; then
  EXTRA_ANSWERS+=(--data custom_domain=example.com)
  OWNED+=(app/worker/main.ts app/tests/e2e/signIn.spec.ts)
  OWNED_SOURCES+=("{% if social_login %}worker{% endif %}/main.ts" "tests/e2e/{% if social_login %}signIn.spec.ts{% endif %}")
  KEPT+=(app/worker/auth/accounts.ts)
  KEPT_SOURCES+=("{% if social_login %}worker{% endif %}/auth/accounts.ts")
fi

step "Snapshot this template, uncommitted changes included"
cp -R "$ROOT" "$TEMPLATE"
rm -rf "$TEMPLATE/node_modules"
commit_all "$TEMPLATE" "Snapshot"

step "Render project-template"
uvx copier copy --quiet --defaults --data project_name="Template Test" "$BASE_TEMPLATE" "$PROJECT"
git -C "$PROJECT" init --quiet --initial-branch main
commit_all "$PROJECT" "project-template"

step "Layer this template on top, with project-template's answers"
(cd "$PROJECT" && uvx copier copy --quiet --defaults --overwrite --vcs-ref HEAD --data-file .copier-answers.yml \
  --data cloudflare_account_id=0123456789abcdef0123456789abcdef --data github_owner_id=1 --data github_repo_id=2 \
  --data social_login="$SOCIAL_LOGIN" "${EXTRA_ANSWERS[@]}" "$TEMPLATE" .)
changed=$(git -C "$PROJECT" diff --name-only)
[ "$changed" = "app/package.json" ] || { printf 'Changed files of project-template:\n%s\n' "$changed"; exit 1; }
git -C "$PROJECT" show HEAD:app/package.json > "$WORK/base-package.json"
node --input-type=module - "$WORK/base-package.json" "$APP/package.json" <<'EOF'
// package.json keeps every script, package and lint-staged rule that project-template gave it.
import { readFileSync } from "node:fs";
const [base, layered] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file, "utf8")));
const missing = [
  ...Object.keys(base.scripts).filter((name) => !(name in layered.scripts)).map((name) => `script ${name}`),
  ...Object.keys(base.devDependencies).filter((name) => !(name in layered.devDependencies)).map((name) => `package ${name}`),
];
if (JSON.stringify(base["lint-staged"]) !== JSON.stringify(layered["lint-staged"])) missing.push("lint-staged rules");
if (missing.length > 0) throw new Error(`package.json lost: ${missing.join(", ")}`);
EOF
commit_all "$PROJECT" "cloudflare-app-template"
js=$(git -C "$PROJECT" ls-files '*.js' '*.mjs' '*.cjs'; git -C "$TEMPLATE" ls-files '*.js' '*.mjs' '*.cjs' '*.js.jinja' '*.mjs.jinja')
[ -z "$js" ] || { printf 'JavaScript files, where everything is TypeScript:\n%s\n' "$js"; exit 1; }

step "Lint the workflows, with the shared ones wired in locally"
LINT="$WORK/lint/.github/workflows"
mkdir -p "$LINT"
cp "$ROOT"/.github/workflows/*.yml "$LINT/"
for workflow in move-live release; do
  cp "$ROOT/.github/workflows/$workflow.yml" "$LINT/shared-$workflow.yml"
  cp "$PROJECT/.github/workflows/$workflow.yml" "$LINT/project-$workflow.yml"
done
sed -i 's#michaltalaga/cloudflare-app-template/\.github/workflows/\([a-z-]*\.yml\)@main#./.github/workflows/shared-\1#' "$LINT"/project-*.yml
git -C "$WORK/lint" init --quiet
(cd "$WORK/lint" && uvx --from actionlint-py actionlint)

step "Install the app"
(cd "$APP" && npm install --no-audit --no-fund --loglevel error)
if [ -z "${CHROMIUM_PATH:-}" ]; then (cd "$APP" && npx playwright install --with-deps chromium); fi

step "Hook tests"
(cd "$PROJECT" && node --test ".claude/hooks/*.test.ts")

step "A release of the project: its first, then none while nothing deployed changed, then the next"
expect_tag() { local tag; tag=$(node "$APP/infra/release/main.ts" tag); [ "$tag" = "$1" ] || { echo "The release is '$tag', not '$1'."; exit 1; }; }
expect_tag v0.1.0
node "$APP/infra/release/main.ts" notes
git -C "$PROJECT" tag v0.1.0
git -C "$PROJECT" commit --quiet --no-verify --allow-empty -m "Nothing deployed"
expect_tag ""
printf '\n' >> "$APP/public/index.html"
git -C "$PROJECT" commit --quiet --no-verify --all -m "A deployed change"
expect_tag v0.1.1
git -C "$PROJECT" tag --delete v0.1.0 > /dev/null
git -C "$PROJECT" reset --quiet --hard HEAD~2

step "Write the screenshot baselines, as a first run outside CI does"
(cd "$APP" && npx playwright test --update-snapshots=missing)
ls "$APP"/tests/e2e/*-snapshots/*.png

step "npm run check"
(cd "$APP" && npm run check)

step "A visible change fails the screenshot"
sed -i 's#<h1>#<h1 style="padding-top: 4rem">#' "$APP/public/index.html"
if (cd "$APP" && CI=1 npx playwright test >/dev/null 2>&1); then echo "The screenshot missed a visible change."; exit 1; fi
git -C "$PROJECT" checkout --quiet -- app/public/index.html
commit_all "$PROJECT" "Baselines"

step "An update leaves the files the project owns alone"
for file in "${OWNED[@]}"; do printf '\n' >> "$PROJECT/$file"; done
commit_all "$PROJECT" "The project changes its own files"
SOURCE="$TEMPLATE/template/{{app_dir}}"
for file in "${OWNED_SOURCES[@]}" "${KEPT_SOURCES[@]}"; do
  printf '\n// next version\n' >> "$SOURCE/$file"
done
commit_all "$TEMPLATE" "Next version"
(cd "$PROJECT" && uvx copier update --quiet --defaults --answers-file .copier-answers.cloudflare.yml)
for file in "${OWNED[@]}"; do
  git -C "$PROJECT" diff --quiet HEAD -- "$file" || { echo "The update changed $file."; exit 1; }
done
for file in "${KEPT[@]}"; do
  grep -q "next version" "$PROJECT/$file" || { echo "The update didn't bring the template's change to $file."; exit 1; }
done

step "All passed"
