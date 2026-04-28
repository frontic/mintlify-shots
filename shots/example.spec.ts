import { test, waitForReady } from "./fixtures";

// Smoke test against the public Mintlify docs. Lets you verify the pipeline
// end-to-end after `pnpm install` without configuring auth or running an app
// locally. Replace this file with your own specs once you've adopted the kit.

test("example/mintlify-home", async ({ page, shot }) => {
  await page.goto("/");
  await waitForReady(page);
  await shot();
});
