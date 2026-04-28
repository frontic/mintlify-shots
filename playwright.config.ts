import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import appConfig from "./screenshots.config.ts";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const authStatePath = path.join(rootDir, appConfig.authStatePath);

const sharedUse = {
  baseURL: appConfig.baseUrl,
  // Only attach storageState when it's been captured by `pnpm shots:login`.
  // Public sites work without it; gated apps will get a clear "not logged in" failure.
  ...(existsSync(authStatePath) ? { storageState: authStatePath } : {}),
  viewport: appConfig.defaultViewport,
  deviceScaleFactor: 2,
  ignoreHTTPSErrors: true,
  navigationTimeout: 30_000,
};

export default defineConfig({
  testDir: "shots",
  fullyParallel: false,
  workers: 1,
  retries: 2,
  reporter: [["list"]],
  forbidOnly: true,
  expect: { timeout: 10_000 },
  projects: [
    {
      name: "light",
      use: { ...devices["Desktop Chrome"], ...sharedUse, colorScheme: "light" },
    },
    {
      name: "dark",
      use: { ...devices["Desktop Chrome"], ...sharedUse, colorScheme: "dark" },
    },
  ],
});
