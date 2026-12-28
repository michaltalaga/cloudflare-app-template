# Shared memory

Lasting decisions and hard-won facts about this template repository, one line each. Notes that every Cloudflare app needs go in `template/.claude/rules/cloudflare.md.jinja` instead.

## Decisions

- Moving `live` is a workflow of its own, started by CI's announcement `main-passed` (project-template's events), so this layer adds files and never edits project-template's CI. It was `workflow_run` until 2026-12-17, which GitHub doesn't start after a CI run a workflow started, so a fix by Fix CI never went live.
- Releases (Michal, 2026-12-24, as in another project of his): every move of `live` that deploys something is a release with notes for the app's users, each change marked **New:**, **Changed:** or **Fixed:** (Michal, 2026-12-28). Claude writes them from the whole messages of the commits; subject lines alone say too little, and a line of notes written with each change would have to be remembered by every session. The code is rendered into the project (`infra/release/`), because it reads the project's watch paths with the code in `infra/cloudflare/`.
- No framework or build tool: the app serves `public/` as it is until it adds its own build. Browser tests run on `wrangler dev`, so they fit any Cloudflare app.
- Copier can't merge two templates' JSON, so this layer renders the whole app `package.json` on the first copy; `scripts/test-template.sh` fails if it drops anything project-template put in it.
- Social login is Better Auth in one Durable Object, through `kysely-durable-objects`, not D1 (Michal, 2026-12-16): Durable Objects are what the apps already use. It is an option, off by default, since an app without users needs none of it.
- Roles (Michal, 2026-12-16): the first account to sign in is admin and sees every account; whenever no account is admin, the oldest becomes it, which also covers accounts made before roles existed.
- Sign-in client IDs are Worker secrets, like the client secrets, not `vars` in `wrangler.jsonc`: projects' repositories may be public (Michal, 2026-12-16).

## Learned

- Screenshots made in a cloud session failed in CI because of font hinting, not the browser's version (measured 2026-12-24): CI's machines hint fonts, which rounds each letter of a web font to whole pixels, so words came out up to 9 pixels wider or narrower; a cloud session's fonts are set not to. Chromium's `--font-render-hinting=none` gives the same widths on both. What still differs is the shade at some letters' edges.
- Copier's `_copier_operation` works in `_exclude` (matched against the rendered path) but not in `_skip_if_exists`, and Copier recreates a `_skip_if_exists` file the project deleted. So files the project owns after the first copy are excluded on update.
- Playwright's `maxDiffPixelRatio` hides real changes on a sparse page: a heading moved by 4rem stayed under 1%. Use a small `maxDiffPixels`.
- Better Auth's Kysely adapter runs a transaction only when its `transaction` setting is on (and always for MySQL), and `kysely-durable-objects` throws on any; so it works with `type: "sqlite"` and that setting left out (checked in 1.7.30).
- Better Auth's generic OAuth plugin takes a plain OAuth server's account id from the user info's `id`, not `sub` (`sub` only with OIDC discovery); a stand-in server that answers `sub` fails with "Unable to derive provider account identity".
- A var in `wrangler.jsonc` replaces a Worker secret of the same name on deploy, and the secret's value is lost; removing the var later doesn't bring it back (seen 2026-12-16).
