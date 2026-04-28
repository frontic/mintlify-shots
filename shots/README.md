# Screenshot tests

Each file under this directory is a Playwright spec. Tests are named after the `<Screenshot>` directive they back, run twice (once per theme), and produce a light + dark PNG pair.

## Convention

- Spec lives at `shots/{section}.spec.ts` (or anywhere under `shots/` — only the test title matters for matching)
- The test title equals `{section}/{stem}` — this is the string the `<Screenshot name="...">` directive in MDX refers to
- The shot is saved to `images/{section}/{stem}-{theme}.png`

## Template

```ts
import { test, waitForReady } from "./fixtures";

test("api/new-block-dialog", async ({ page, shot }) => {
  await page.goto("/admin/api");
  await waitForReady(page);
  await page.getByTestId("new-block").click();
  const dialog = page.locator("[role=dialog]");
  await dialog.waitFor();
  await shot(undefined, { clip: dialog });
});
```

`shot()` with no arguments derives the filename from the test title. Pass a string to override (`shot("alt-stem")`), a `Locator` to `clip` for an element screenshot, or a rectangle for an explicit crop.

## MDX usage

```mdx
<Screenshot
  name="api/new-block-dialog"
  caption="The Create Block dialog"
  alt="Create Block dialog with name and storage fields"
/>
```

Running `pnpm shots` picks up the directive, runs the matching test (twice, once per theme project), and writes/rewrites the `<Frame>` block that follows the directive with the correct `<img>` tags.

## Running

```sh
pnpm shots                                # only tests with missing PNG pairs
pnpm shots --force                        # recapture everything
pnpm shots --force --name api/foo         # recapture a single shot
pnpm shots --file path/to/page.mdx        # scope to one MDX
pnpm exec playwright test --ui            # debug a flaky test visually
```

## Auth

If your app is gated, run `pnpm shots:login` once. A headful browser opens, you log in, and the script saves the resulting `storageState` to `.screenshots/auth.json`. Subsequent runs reuse it. Public sites need no setup.

## Per-app setup (`appInit`)

Most apps need a tiny amount of pre-test setup: pin a tenant cookie, hide an ephemeral banner, seed `localStorage`. The fixture exposes an `appInit` option for this — extend `test` and override it in your own file:

```ts
// shots/_app-init.ts
import { test as base } from "./fixtures";

export const test = base.extend({
  appInit: async ({}, use) => {
    await use(async (context) => {
      await context.addCookies([
        { name: "project", value: "abc-123", url: "https://app.example.com" },
      ]);
      await context.addInitScript(() => {
        const css = `header [class*="bg-destructive"] { display: none !important; }`;
        const style = document.createElement("style");
        style.textContent = css;
        document.head.appendChild(style);
      });
    });
  },
});
```

Then import `test` from `_app-init.ts` instead of `fixtures.ts` in your specs. The default `appInit` is a no-op.

## Constraining size

Detail shots (dialogs, side panels) end up rendered at full content width by default, which dwarfs full-page shots on the same page. Cap them with `width` and/or `height` on the directive — both take Tailwind tokens or CSS lengths:

```mdx
<Screenshot name="..." width="md" alt="..." />        {/* short+wide dialogs */}
<Screenshot name="..." width="600px" alt="..." />     {/* explicit length */}
<Screenshot name="..." height="600px" alt="..." />    {/* tall vertical forms */}
```

**Tailwind tokens** (e.g. `md`, `96`) emit a class (`max-w-md` / `max-h-96`). **CSS lengths** (e.g. `600px`, `40rem`) emit an inline `style={{ maxWidth: "..." }}` instead — Mintlify doesn't run Tailwind JIT, so arbitrary `max-h-[600px]` classes don't render.

Common width tokens: `sm` (384px), `md` (448px), `lg` (512px), `2xl` (672px). Common height tokens: `64` (256px), `80` (320px), `96` (384px). For anything taller than 96, use a length like `height="500px"`.

## Skipping a shot

Add `skip="true"` to the directive when the feature isn't ready (e.g. behind a feature flag). The CLI won't run its test, and the next sync removes any existing `<Frame>` block following the directive — the doc renders without a broken image. Remove `skip` later and the next `pnpm shots` regenerates the Frame.

```mdx
<Screenshot name="..." skip="true" alt="..." />
```
