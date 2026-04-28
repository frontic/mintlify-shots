import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  test as base,
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import appConfig from "../screenshots.config.ts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export type Theme = "light" | "dark";

export interface ShotOptions {
  clip?: Locator | { x: number; y: number; width: number; height: number };
  fullPage?: boolean;
  /** Skip the page-ready wait (networkidle, fonts, spinners). Default false. */
  skipReady?: boolean;
}

export type Shot = (name?: string, options?: ShotOptions) => Promise<string>;

/**
 * Override this in your own fixture file (e.g. by re-exporting `test` after
 * `test.use({...})`) to inject cookies, hide ephemeral banners, seed
 * localStorage, or otherwise prepare the app before each test navigates.
 *
 * Runs once per Playwright context. The default is a no-op.
 *
 * Example — pin a project cookie and hide an error banner:
 *
 *   import { test as base } from "./fixtures";
 *
 *   export const test = base.extend({
 *     appInit: async ({}, use) => {
 *       await use(async (context) => {
 *         await context.addCookies([
 *           { name: "project", value: "abc-123", url: "https://app.example.com" },
 *         ]);
 *         await context.addInitScript(() => {
 *           const css = `header [class*="bg-destructive"] { display: none !important; }`;
 *           const style = document.createElement("style");
 *           style.textContent = css;
 *           document.head.appendChild(style);
 *         });
 *       });
 *     },
 *   });
 */
export type AppInit = (context: BrowserContext) => Promise<void> | void;

/**
 * Wait for the page to be visually settled before screenshotting:
 * networkidle, fonts loaded, no visible loading indicators, two animation frames.
 */
export async function waitForReady(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForFunction(
    () => {
      const selectors = [
        ".animate-spin",
        '[role="progressbar"]',
        '[data-loading="true"]',
        '[data-state="loading"]',
        '[aria-busy="true"]',
        '[data-slot="skeleton"]',
      ];
      for (const sel of selectors) {
        for (const el of document.querySelectorAll<HTMLElement>(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && el.offsetParent !== null) return false;
        }
      }
      return true;
    },
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

function outputPathFor(stem: string, theme: Theme): string {
  return path.join(rootDir, appConfig.imagesRoot, `${stem}-${theme}.png`);
}

function isLocator(value: unknown): value is Locator {
  return !!value && typeof value === "object" && typeof (value as Locator).screenshot === "function";
}

export const test = base.extend<{ shot: Shot; theme: Theme; appInit: AppInit }>({
  appInit: [async ({}, use) => use(() => {}), { option: true }],
  context: async ({ context, appInit }, use) => {
    await appInit(context);
    await use(context);
  },
  theme: async ({}, use, testInfo) => {
    await use(testInfo.project.name as Theme);
  },
  shot: async ({ page }, use, testInfo) => {
    const theme = testInfo.project.name as Theme;
    const fn: Shot = async (name, options) => {
      const stem = name ?? testInfo.title;
      const file = outputPathFor(stem, theme);
      const clip = options?.clip;
      if (!options?.skipReady) await waitForReady(page);
      if (clip && isLocator(clip)) {
        await clip.screenshot({ path: file, type: "png" });
      } else if (clip) {
        await page.screenshot({ path: file, type: "png", clip });
      } else {
        await page.screenshot({ path: file, type: "png", fullPage: options?.fullPage });
      }
      testInfo.attachments.push({ name: `shot:${stem}`, path: file, contentType: "image/png" });
      return file;
    };
    await use(fn);
  },
});

export { expect };
