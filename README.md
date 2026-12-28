# cloudflare-app-template

What a web app on Cloudflare Workers needs to deploy safely and to be tested in a browser, as a [Copier](https://copier.readthedocs.io) template layered on top of [project-template](https://github.com/michaltalaga/project-template). It holds nothing tied to one app: no framework and no build tool.

## Use

```sh
uvx copier copy gh:michaltalaga/project-template my-app        # the base comes first
cd my-app
uvx copier copy --data-file .copier-answers.yml gh:michaltalaga/cloudflare-app-template .
node scripts/update-templates.ts                                  # later: pull in this and every other template's changes
```

`--data-file` reuses project-template's answers. Copier then asks for the Worker's name, the Cloudflare account, an optional domain, the build token, the Claude cloud environment and the GitHub repository, and keeps the answers in `.copier-answers.cloudflare.yml`. When it asks to replace the app's `package.json`, say yes: the new one keeps everything project-template put in it.

## What a project gets

- **Deploys from the branch `live`.** When CI announces that `main` passed (project-template's events), the workflow "Move live" moves `live` forward to the tested commit and announces `live-moved`, and Cloudflare Workers Builds deploys it. Untested code never deploys, and a change to docs, workflows or tests alone doesn't deploy.
- **Release notes people can read.** Each time `live` moves with something deployed changed, the workflow "Release" makes a release on GitHub, with notes that Claude writes from the commits: what is new, changed or fixed for the app's users. It needs project-template's Actions secret `CLAUDE_CODE_OAUTH_TOKEN`; where Claude can't be reached, the notes only link to the commits.
- **Cloudflare settings as code** in the app's folder: `wrangler.jsonc`, and `wrangler.builds.jsonc` for what wrangler can't hold (the build trigger and its watch paths). `npm run deploy` applies both.
- **Browser tests**: Playwright against the app as `wrangler dev` serves it, with screenshot comparisons, plus a starter page and test.
- **Rules for Claude** in `.claude/rules/cloudflare.md`.
- **Social login, if asked for** (`social_login`, off by default): sign-in with Google, Microsoft, GitHub, Discord or Facebook through [Better Auth](https://better-auth.com), with every account and session in one Durable Object's own database, an account page where a user can delete their account, roles (the first account to sign in is admin and sees every account), local accounts a click away while building, and a browser test that signs in at a stand-in provider. `.claude/rules/social-login.md` says how to register the app with each provider and where its secrets go.

## One-time setup for each app

1. Create the GitHub repository first: Copier asks for its numeric ID.
2. In Cloudflare: give Cloudflare's GitHub app access to the repository, and have a build token with Account > Workers Builds Configuration > Edit (made in a Worker's build settings; one token can serve every app).
3. A Claude Code cloud environment whose network settings hold the Cloudflare API token.
4. From a Claude cloud session on that environment, in the app's folder: `CLOUDFLARE_API_TOKEN=x NODE_USE_ENV_PROXY=1 node infra/cloudflare/main.ts`. It creates the Worker, connects the repository and creates the trigger. From then on every push to `main` that passes CI deploys.

## How changes reach projects

- **Moving `live`, and releases.** A project's workflows only call the shared workflows and action in `.github/` here, at `@main`, so a change reaches every project at once and must keep working with the callers projects already have.
- **Everything else** is copied into the project and merged by `node scripts/update-templates.ts`, project-template's script, which updates every template the project is made from and finds this one by its answers file. The app's `package.json`, `wrangler.jsonc`, starter page and starter test belong to the project after the first copy, and updates leave them alone.

## Test

`npm ci && npm run check` type-checks and tests the move-live action. `scripts/test-template.sh` renders a project from project-template with this template on top and checks it (`SOCIAL_LOGIN=true` turns that option on): only project-template's `package.json` is replaced and it keeps everything it had, the workflows are valid, a release is made only of a deployed change, `npm run check` passes (infra tests and browser tests), a visible change fails the screenshot, and an update leaves the project's own files alone. CI runs both on every push, the render with social login off and on.
