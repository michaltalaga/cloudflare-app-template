# cloudflare-app-template: rules

This repository is a Copier template layered on top of `michaltalaga/project-template`: what any web app on Cloudflare Workers needs to deploy and to be tested in a browser. `template/` is what Copier renders into a project. The workflow and the action at the root of `.github/` are shared: projects call them at `@main`, so a push here changes every project's deploy at once.

- project-template's rules apply here too: its `template/CLAUDE.md.jinja` (how we work, clean code, tests, docs). Read `{{ … }}` in them as this repository's values.
- The Cloudflare rules every project gets are imported at the end, and they apply here too.
- Keep only what any Cloudflare app needs. A framework, a build tool or anything one app wants belongs in that app. Assume nothing about what kind of app it is (a game, a site, an API), and name no real project, not even as an example.
- Everything is TypeScript, run by Node as it is (no build step).
- Never render a file that project-template renders, except the app's `package.json` on the first copy. Add files of this layer's own instead, and put rules for Claude in `.claude/rules/`.
- A shared workflow or action must keep working for projects that haven't run `copier update` yet: add inputs with defaults, never rename or remove one.
- Before pushing, run `npm run check` and `scripts/test-template.sh`. CI runs both.

@docs/memory.md

@template/.claude/rules/cloudflare.md.jinja
