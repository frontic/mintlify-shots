import { expect, type Page } from "@playwright/test";

export async function clickTab(page: Page, name: string | RegExp): Promise<void> {
  const tab = page.getByRole("tab", { name });
  await tab.waitFor();
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await page.waitForLoadState("networkidle");
}
