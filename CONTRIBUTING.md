# Contributing

`mintlify-shots` is a **snapshot kit**, not an actively-developed framework. It's the code Frontic uses internally to keep our Mintlify docs full of accurate light/dark screenshots, lifted out so others can use it. We push updates when we make meaningful changes upstream, but we don't promise:

- a release schedule
- backward compatibility between snapshots
- timely review of issues or PRs

If that's a problem for your use case, **fork it** — that's the recommended pattern. The code is small and easy to own.

## What we'll happily merge

- Bug fixes that are reproducible from the example spec
- Doc clarifications (typos, missing setup steps, confusing wording)
- Compatibility patches for newer Playwright / Node / Mintlify versions
- Small generic improvements that don't add config surface area

## What we probably won't merge

- New configuration options we don't use ourselves — they age into dead code
- Per-app integrations (auth providers, headless CMSes, specific test frameworks)
- Refactors that don't fix a real bug
- New dependencies

## Working on a change

```sh
pnpm install
pnpm exec playwright install chromium
cp .env.example .env       # leave APP_BASE_URL=https://docs.mintlify.com
pnpm shots                 # captures the example, syncs the example MDX (if any)
```

Then run your change end-to-end against the example spec in `shots/example.spec.ts` before opening a PR.

## Reporting an issue

Include:

- The full `pnpm shots` output (errors and warnings)
- The relevant slice of your `screenshots.config.ts` and `.env`
- Versions: `node --version`, `pnpm --version`, `pnpm playwright --version`
- A minimal MDX + spec pair that reproduces it, if you can

Anything that boils down to "my app is hard to capture" is almost always a fixture or wait-strategy problem in your repo, not a bug here. Read [docs/how-it-works.md](docs/how-it-works.md) and [.claude/skills/docs-screenshots/SKILL.md](.claude/skills/docs-screenshots/SKILL.md) before filing.
