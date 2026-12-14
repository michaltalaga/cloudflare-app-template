# Shared memory

Lasting decisions and hard-won facts about this template repository, one line each. Notes that every Cloudflare app needs go in `template/.claude/rules/cloudflare.md.jinja` instead.

## Decisions

- Moving `live` is a workflow of its own, started when CI completes (`workflow_run`), so this layer adds files and never edits project-template's CI.
- No framework or build tool: the app serves `public/` as it is until it adds its own build. Browser tests run on `wrangler dev`, so they fit any Cloudflare app.
- Copier can't merge two templates' JSON, so this layer renders the whole app `package.json` on the first copy; `scripts/test-template.sh` fails if it drops anything project-template put in it.

## Learned

- Copier's `_copier_operation` works in `_exclude` (matched against the rendered path) but not in `_skip_if_exists`, and Copier recreates a `_skip_if_exists` file the project deleted. So files the project owns after the first copy are excluded on update.
- Playwright's `maxDiffPixelRatio` hides real changes on a sparse page: a heading moved by 4rem stayed under 1%. Use a small `maxDiffPixels`.
