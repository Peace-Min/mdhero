import { test, expect, type Page } from "@playwright/test";
import { launch, openPath, fake } from "./support/app";

// The view, the preview and the editor show the same place in the document.

const A = "/docs/a.md";
const open = async (page: Page, body: string, mode?: string) => {
  await launch(page, { files: { [A]: body }, openAtLaunch: [A] });
  if (mode) await page.getByRole("button", { name: mode, exact: true }).click();
  await page.waitForTimeout(300);
};
/** The source line at the top of the editor. */
const editorTop = (page: Page) =>
  page.locator("textarea.editor").evaluate((e: HTMLTextAreaElement) => {
    const line = Math.round(e.scrollTop / parseFloat(getComputedStyle(e).lineHeight));
    return e.value.split("\n")[line];
  });
const number = (s: string | null | undefined) => Number(/\d+/.exec(s ?? "")?.[0]);

test("frontmatter does not put the preview ahead of the editor", async ({ page }) => {
  const matter = Array.from({ length: 18 }, (_, i) => `key${i}: v`).join("\n");
  const body = Array.from({ length: 80 }, (_, i) => `## Part ${i}\n`).join("\n");
  await open(page, `---\n${matter}\n---\n${body}`, "Split");
  await page.locator("textarea.editor").evaluate((e) => { e.scrollTop = 60 * parseFloat(getComputedStyle(e).lineHeight); });
  await page.waitForTimeout(300);
  const shown = await page.locator("main.split-preview h2").evaluateAll((all) => {
    const top = document.querySelector("main.split-preview")!.getBoundingClientRect().top;
    return all.find((h) => h.getBoundingClientRect().bottom > top)?.textContent;
  });
  expect(Math.abs(number(shown) - number(await editorTop(page)))).toBeLessThanOrEqual(1);
});

test("text typed at the end shows in the preview", async ({ page }) => {
  await open(page, "text\n\n".repeat(60) + "| a |\n| - |\n" + "| 1 |\n".repeat(25), "Split");
  await page.locator("textarea.editor").evaluate((e: HTMLTextAreaElement) => {
    e.focus();
    e.setSelectionRange(e.value.length, e.value.length);
  });
  await page.keyboard.type("\nthe last words");
  await expect(page.locator("main.split-preview").getByText("the last words")).toBeInViewport();
});

test("text typed in a short source shows in a preview that is taller", async ({ page }) => {
  // Everything fits the editor, so there is no scrolling to follow.
  await open(page, "# Big\n".repeat(16), "Split");
  await page.locator("textarea.editor").evaluate((e: HTMLTextAreaElement) => {
    e.focus();
    e.setSelectionRange(e.value.length, e.value.length);
  });
  expect(await page.locator("textarea.editor").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThan(2);
  await page.keyboard.type("the last words");
  await expect(page.locator("main.split-preview").getByText("the last words")).toBeInViewport();
});

test("either split pane reaches the end when the other does", async ({ page }) => {
  await open(page, "text\n\n".repeat(80) + "# Big\n\n".repeat(20), "Split");
  const left = (selector: string) => page.locator(selector).evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop);
  await page.locator("textarea.editor").evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await expect.poll(() => left("main.split-preview")).toBeLessThan(2);
  await page.waitForTimeout(300);
  await page.locator("main.split-preview").evaluate((e) => { e.scrollTop = 0; });
  await expect.poll(() => page.locator("textarea.editor").evaluate((e) => e.scrollTop)).toBe(0);
  await page.waitForTimeout(300);
  await page.locator("main.split-preview").evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await expect.poll(() => left("textarea.editor")).toBeLessThan(2);
});

test("switching between View and Edit keeps the row of a long table", async ({ page }) => {
  await open(page, "| a |\n| - |\n" + Array.from({ length: 80 }, (_, i) => `| row ${i} |`).join("\n") + "\n\nend\n");
  const rowShown = () =>
    page.locator("article td").evaluateAll((all) => all.find((c) => c.getBoundingClientRect().bottom > 80)?.textContent);
  await page.evaluate(() => window.scrollTo(0, 1600));
  const before = number(await rowShown());
  expect(before).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect.poll(async () => Math.abs(number(await editorTop(page)) - before)).toBeLessThanOrEqual(2);
  await page.getByRole("button", { name: "View", exact: true }).click();
  await expect.poll(async () => Math.abs(number(await rowShown()) - before)).toBeLessThanOrEqual(2);
});

test("opening a document again goes back to the row it was left at", async ({ page }) => {
  await open(page, "| a |\n| - |\n" + Array.from({ length: 80 }, (_, i) => `| row ${i} |`).join("\n") + "\n\nend\n");
  const rowShown = () =>
    page.locator("article td").evaluateAll((all) => all.find((c) => c.getBoundingClientRect().bottom > 80)?.textContent);
  await page.evaluate(() => window.scrollTo(0, 1600));
  const before = number(await rowShown());
  expect(before).toBeGreaterThan(20);
  await page.waitForTimeout(700); // the position is saved after a pause
  await page.locator(".tab.active .tab-close").click();
  await expect(page.locator("article td")).toHaveCount(0);
  await openPath(page, A);
  await expect.poll(async () => Math.abs(number(await rowShown()) - before)).toBeLessThanOrEqual(1);
});

test("saving a Windows file keeps its line endings", async ({ page }) => {
  await open(page, "one\r\ntwo\r\n", "Edit");
  await page.locator("textarea.editor").evaluate((e: HTMLTextAreaElement) => { e.focus(); e.setSelectionRange(3, 3); });
  await page.keyboard.type("!");
  await page.keyboard.press("ControlOrMeta+KeyS");
  await expect.poll(async () => (await fake.files(page))[A]).toBe("one!\r\ntwo\r\n");
  // Typing goes on in the same place: the caret does not move after the save.
  await page.keyboard.type("?");
  await expect(page.locator("textarea.editor")).toHaveValue("one!?\ntwo\n");
  await page.keyboard.press("Backspace");
  await expect(page.locator(".tab.active")).not.toContainText("•");
});
