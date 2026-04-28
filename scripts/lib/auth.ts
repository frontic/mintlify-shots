import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const LOGIN_PATH_RE = /\/(login|signin|auth|oauth|sso|callback|verify)(\/|$|\?)/i;

export async function runLoginFlow(loginUrl: string, authPath: string): Promise<void> {
  console.log(`\nOpening ${loginUrl} in a headful browser.`);
  console.log(`Log in, wait until you're on the app dashboard — I'll detect it automatically.\n`);

  const browser = await chromium.launch({
    headless: false,
    args: ["--window-size=1440,900", "--ignore-certificate-errors"],
  });
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: null,
  });
  const page = await context.newPage();
  await page.goto(loginUrl, { waitUntil: "domcontentloaded" });

  const loginOrigin = new URL(loginUrl).origin;
  const authedUrl = await waitForAuthedUrl(page, loginOrigin, 10 * 60_000);
  console.log(`Detected post-login URL: ${authedUrl}`);

  await mkdir(path.dirname(authPath), { recursive: true });
  const state = await context.storageState({ path: authPath });
  await browser.close();

  const lsCount = state.origins.reduce((acc, o) => acc + o.localStorage.length, 0);
  console.log(`\nSaved auth state to ${authPath}`);
  console.log(`Cookies: ${state.cookies.length} · localStorage entries: ${lsCount}`);
}

async function waitForAuthedUrl(
  page: import("@playwright/test").Page,
  loginOrigin: string,
  timeoutMs: number,
): Promise<string> {
  const start = Date.now();
  let stableSince = 0;
  let lastUrl = page.url();

  while (Date.now() - start < timeoutMs) {
    const current = page.url();
    const isSameOrigin = (() => {
      try {
        return new URL(current).origin === loginOrigin;
      } catch {
        return false;
      }
    })();
    const isLoginPath = LOGIN_PATH_RE.test(new URL(current).pathname);

    if (isSameOrigin && !isLoginPath) {
      if (current === lastUrl) {
        if (stableSince === 0) stableSince = Date.now();
        if (Date.now() - stableSince >= 2000) return current;
      } else {
        stableSince = Date.now();
      }
    } else {
      stableSince = 0;
    }
    lastUrl = current;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for post-login URL`);
}
