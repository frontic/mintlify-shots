# How it works

```
Screenshot directive (in MDX)
    └── name="section/stem"  ──────►  shots/section.spec.ts → test("section/stem", ...)
                                           │
                                           ├── Plays in light project  → images/section/stem-light.png
                                           └── Plays in dark project   → images/section/stem-dark.png
                                                                              │
                                                                              ▼
                                              `pnpm shots` rewrites the <Frame> block following the directive
```

Three things to internalise:

- **Test title = directive name.** A spec at `shots/api.spec.ts` with `test("api/playground", ...)` is matched by `<Screenshot name="api/playground" />`. The folder structure under `shots/` is loose; the title is what matters.
- **Two themes, one test.** Each test runs twice (light + dark Playwright projects). You write one spec; you get two PNGs.
- **Sync rewrites Frame blocks idempotently.** Editing a `<Frame>` by hand is a waste — the next sync overwrites it. Edit attributes on the `<Screenshot>` directive (caption, alt, width, height, skip) and let sync regenerate the Frame.

## Lifecycle of a `pnpm shots` run

1. **Parse** — walk every `*.mdx` under the docs root, regex out every `<Screenshot ... />`, extract attributes (`name`, `caption`, `alt`, `width`, `height`, `skip`).
2. **Filter** — narrow by CLI flags: `--name`, `--file`, `--force`. Skip any directive with `skip="true"`.
3. **Decide what to capture** — without `--force`, keep only directives whose PNG pair is incomplete (missing light or dark).
4. **Build a grep** — concatenate the directive names into a Playwright `--grep` regex.
5. **Run Playwright** — invoke `pnpm exec playwright test --grep <regex>`. Each surviving test runs once per `colorScheme` project, writing PNGs to `images/{name}-{theme}.png`.
6. **Sync** — re-walk every MDX file in scope, rewrite the `<Frame>` block immediately following each directive (or insert one if none exists). Idempotent: a no-op run is a no-op.

The tool exits with Playwright's status, so failures still propagate to CI.

## Where the pieces live

| Path | Responsibility |
|------|----------------|
| [scripts/screenshots.ts](../scripts/screenshots.ts) | The `pnpm shots` CLI: arg parsing, directive scoping, Playwright invocation, sync trigger |
| [scripts/lib/parse-directives.ts](../scripts/lib/parse-directives.ts) | Regex parser for `<Screenshot>` tags + attribute extraction |
| [scripts/lib/mdx-sync.ts](../scripts/lib/mdx-sync.ts) | `<Frame>` block builder: decides Tailwind class vs inline `style`, escapes attributes, rewrites in place |
| [scripts/lib/auth.ts](../scripts/lib/auth.ts) | Headful login flow that captures `storageState` for gated apps |
| [shots/fixtures.ts](../shots/fixtures.ts) | Playwright `test` extension with `shot()`, `theme`, `appInit`, `waitForReady()` |
| [shots/helpers.ts](../shots/helpers.ts) | Tiny shared helpers like `clickTab()` |
| [playwright.config.ts](../playwright.config.ts) | Two projects (light, dark), 1440 × 900 viewport at 2× DPR, conditional storageState |
| [screenshots.config.ts](../screenshots.config.ts) | `baseUrl`, `loginUrl`, viewport, paths. Reads from `.env`. |

## The `<Screenshot>` directive

It's plain MDX text. There is no React component to install — Mintlify never renders the directive itself. The CLI rewrites it into a `<Frame>` block (which Mintlify *does* render) before the docs ever build.

Recognised attributes:

| Attribute | Required | Purpose |
|-----------|----------|---------|
| `name` | yes | `{section}/{stem}` — also the matching Playwright test title and the PNG filename |
| `caption` | no | Visible caption under the image |
| `alt` | no | Alt text for both `<img>` tags. Falls back to `caption`. |
| `width` | no | Tailwind `max-w-*` token (`md`, `lg`, `2xl`) or CSS length (`600px`, `40rem`) |
| `height` | no | Tailwind `max-h-*` token (`64`, `96`) or CSS length (`500px`) |
| `skip` | no | `"true"` to disable. The CLI won't capture, and sync strips any existing `<Frame>` block. |

## The Frame block builder

`scripts/lib/mdx-sync.ts` writes the Frame:

- Tailwind tokens become classes (`max-w-md`, `max-h-96`).
- CSS lengths become inline `style={{ maxWidth: "..." }}`. Mintlify doesn't run Tailwind JIT, so arbitrary classes like `max-w-[640px]` don't render — inline style sidesteps that.
- Width or height presence adds `mx-auto` so the constrained image centres.
- Light/dark switching is `className="dark:hidden block"` and `className="hidden dark:block"` — Mintlify's theme toggle flips them.
- Captions and alt text are escaped (`"` → `&quot;`).

## Two-theme rendering

`playwright.config.ts` defines two projects: `light` and `dark`. Each is identical except `colorScheme`. The fixture's `shot()` reads `testInfo.project.name` and writes the PNG with the theme suffix. Every test runs twice with no extra code in your specs.

## Authoring a screenshot end-to-end

1. **Pick a name.** `{section}/{stem}` matching where the doc lives. Examples: `api/playground`, `data/value-composer/compose-dialog`. Stem is kebab-case, descriptive, durable.
2. **Add the directive in the MDX**, where it belongs in the prose flow. Write a real caption and alt — they're visible to readers and the only description for screen readers.
3. **Write the test** in the matching spec file, using `test`, `shot`, and `waitForReady` from `shots/fixtures.ts`.
4. **Capture, scoped to the file you just edited:**
   ```sh
   pnpm shots --file path/to/the.mdx
   ```
   Scoping with `--file` runs only that file's directives and re-syncs only that file's Frame blocks.
5. **Tune sizing** by setting `width` (or `height`) on the directive and re-running with `--file` to re-sync. No recapture needed — sizing only affects render.

## Common races and how to dodge them

These are the failure modes that have actually bitten real projects. Before debugging from scratch, check whether one of these matches.

### Dialog entrance animation captures the top sliver

The dialog wrapper is "visible" before its content is laid out — `dialog.waitFor()` resolves while the dialog is still expanding, and the screenshot captures only the top edge.

**Fix:** wait for inner content (a specific input, heading, label) before clipping:

```ts
await dialog.waitFor();
await dialog.getByRole("textbox", { name: /name/i }).waitFor();
await dialog.getByText(/^Schema Type$/i).waitFor();
await shot(undefined, { clip: dialog });
```

`await page.waitForTimeout(400)` works as a coarse fallback, but content-based waits are more durable.

### Empty body after navigation (SPA suspense race)

You navigated and `waitForReady` passed, but the captured body is blank. The SPA's content boundary suspense is asynchronous and can race networkidle.

**Fix:** prefer direct URL navigation. If you must navigate via clicks, wait for **the specific content you intend to screenshot** to appear:

```ts
await page.getByText(/\d+\s+Records/i).waitFor();
```

That's a content-truth wait, not a timing-truth wait — much harder to flake.

### Auto-fetched data isn't there yet

Some surfaces auto-fetch a sample payload on open. If the screenshot fires before the payload arrives, the dialog renders an empty state.

**Fix:** poll for a marker that proves data arrived, with a generous timeout and a graceful fallback:

```ts
async function waitForPayload(dialog, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const t = await dialog.innerText().catch(() => "");
    if (t.includes('"id"')) return true;
    await dialog.page().waitForTimeout(500);
  }
  return false;  // empty-state shot is better than a flaky one
}
```

### Popover lifecycle vs networkidle

Popovers and floating elements often race networkidle. Skip the ready wait when capturing them:

```ts
await shot(undefined, { skipReady: true });
```

### Default 900 px viewport too short

Tall forms get clipped at the bottom. Bump the viewport on the spec:

```ts
await page.setViewportSize({ width: 1440, height: 1400 });
```

Do this only when you actually need it — fixed viewport sizes complicate visual diffs.

## When in doubt

- **Don't edit Frame blocks by hand.** Edit the directive, run sync.
- **Don't fight a flaky shot with retries.** Find the race condition (one of the four above) and fix it deterministically.
- **Don't shrink a PNG to make it fit.** Cap with `width` on the directive.
