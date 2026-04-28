import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), ".env") });

export interface ScreenshotsConfig {
  /** Origin of the app you're capturing. Required. */
  baseUrl: string;
  /** Path on `baseUrl` that opens the login form. Used by `pnpm shots:login`. */
  loginUrl: string;
  /** Capture viewport. Effective pixel size is doubled by `deviceScaleFactor: 2`. */
  defaultViewport: { width: number; height: number };
  /** Where Playwright reads the saved login session from. Relative to repo root. */
  authStatePath: string;
  /** Where captured PNGs land and where MDX `<img src="/...">` paths resolve to. */
  imagesRoot: string;
}

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(
      `[mintlify-shots] Missing ${name}. Set it in .env (see .env.example) before running pnpm shots.`,
    );
  }
  return value;
}

const config: ScreenshotsConfig = {
  baseUrl: required("APP_BASE_URL"),
  loginUrl: process.env.APP_LOGIN_URL ?? "/login",
  defaultViewport: { width: 1440, height: 900 },
  authStatePath: ".screenshots/auth.json",
  imagesRoot: "images",
};

export default config;
