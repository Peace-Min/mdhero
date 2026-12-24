import { test, expect, type Page } from "@playwright/test";
import { launch } from "./support/app";

// Everything that reaches the internet is off until switched on in Settings.

const A = "/docs/notes.md";
const PIXEL = "https://images.example/a.png";
const DOC = `# Notes\n\n![pic](${PIXEL})\n\n<div style="background-image:url(${PIXEL}?css)">x</div>\n`;

/** Requests that a policy did not stop before they left the page. */
function webRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (!["localhost", ""].includes(new URL(r.url()).hostname)) seen.push(r.url());
  });
  page.on("requestfailed", (r) => {
    if (r.failure()?.errorText.includes("csp")) seen.splice(seen.indexOf(r.url()), 1);
  });
  return seen;
}

test("by default nothing is requested and nothing offers to", async ({ page }) => {
  const seen = webRequests(page);
  await launch(page, { files: { [A]: DOC }, openAtLaunch: [A] });
  await page.waitForTimeout(500);
  expect(seen).toEqual([]);

  await expect(page.locator(".opt-url")).toHaveCount(0);
  await page.locator(".tabbar .home-tab").click();
  await expect(page.locator(".quick-actions")).toBeVisible();
  await expect(page.getByText("Open URL")).toHaveCount(0);
  await page.locator("header.toolbar .btn-primary").click();
  await expect(page.locator(".browse-btn")).toBeVisible();
  await expect(page.locator(".url-row")).toHaveCount(0);
});

test("each feature comes back when it is switched on", async ({ page }) => {
  const seen = webRequests(page);
  await launch(page, { files: { [A]: DOC }, openAtLaunch: [A] });
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByText("AI Lookup", { exact: true })).toHaveCount(0);
  for (const label of ["Open from URL", "Load web images", "AI and web search menu"]) {
    await expect(page.getByLabel(label)).not.toBeChecked();
    await page.getByLabel(label).check();
  }
  await expect(page.getByText("AI Lookup", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".opt-url").first()).toBeVisible();

  await page.reload();
  await expect.poll(() => seen).toContain(PIXEL);
});
