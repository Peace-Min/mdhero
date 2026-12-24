import { test, expect } from "@playwright/test";
import { launch, fake } from "./support/app";

// The buttons above the editor, in Edit and in Split.

const A = "/docs/notes.md";
const button = (name: string) => `.format-toolbar button[aria-label="${name}"]`;

test.afterEach(async ({ page }) => {
  expect(await fake.unknown(page)).toEqual([]);
});

for (const mode of ["Edit", "Split"]) {
  test(`${mode}: buttons format the text, keep the focus and can be undone`, async ({ page }) => {
    await launch(page, { files: { [A]: "Title\n\nword\n" }, openAtLaunch: [A] });
    await expect(page.locator(".format-toolbar")).toHaveCount(0);
    await page.getByRole("button", { name: mode, exact: true }).click();
    const editor = page.locator("textarea.editor");
    await editor.evaluate((el: HTMLTextAreaElement) => { el.focus(); el.setSelectionRange(2, 2); });

    await page.locator(button("Heading 1")).click();
    await expect(editor).toHaveValue("# Title\n\nword\n");
    await expect(editor).toBeFocused();
    if (mode === "Split") await expect(page.locator(".split-preview h1")).toHaveText("Title");

    await editor.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(9, 13));
    await page.locator(button("Bold")).click();
    await expect(editor).toHaveValue("# Title\n\n**word**\n");
    await page.keyboard.press("ControlOrMeta+KeyZ");
    await expect(editor).toHaveValue("# Title\n\nword\n");
    await page.keyboard.press("ControlOrMeta+KeyZ");
    await expect(editor).toHaveValue("Title\n\nword\n");
  });
}

test("the text starts below the buttons, also when they wrap", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await launch(page, { files: { [A]: "a\n".repeat(200) }, openAtLaunch: [A] });
  await page.getByRole("button", { name: "Split", exact: true }).click();
  const bar = (await page.locator(".format-toolbar").boundingBox())!;
  const text = (await page.locator("textarea.editor").boundingBox())!;
  const tabs = (await page.locator(".tabbar").boundingBox())!;
  expect(bar.height).toBeGreaterThan(50);
  expect(Math.round(bar.y)).toBe(Math.round(tabs.y + tabs.height));
  expect(Math.round(text.y)).toBe(Math.round(bar.y + bar.height));
  expect(Math.round(text.y + text.height)).toBe(600);
});

test("the buttons can be switched off, and zen mode hides them", async ({ page }) => {
  await launch(page, { files: { [A]: "a\n" }, openAtLaunch: [A] });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.locator(".format-toolbar")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+KeyF");
  await expect(page.locator(".format-toolbar")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Shift+KeyF");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Formatting toolbar").uncheck();
  await expect(page.locator(".format-toolbar")).toHaveCount(0);
});

// The text is painted by a layer under the textarea, so bold must not be wider
// than the plain text the caret follows. Font fallback differs per system.
test("bold text stays under the caret on Windows", async ({ page }) => {
  test.skip(process.platform !== "win32");
  await launch(page, { files: { [A]: "# 회의록 정리 (1)\n\n**굵은 글자, bold!**\n" }, openAtLaunch: [A] });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const widths = await page.locator(".editor-syntax .md-heading, .editor-syntax .md-strong").evaluateAll((spans) =>
    spans.map((el) => {
      const bold = el.getBoundingClientRect().width;
      (el as HTMLElement).style.fontWeight = "400";
      return [bold, el.getBoundingClientRect().width];
    }),
  );
  expect(widths.length).toBeGreaterThan(1);
  for (const [bold, plain] of widths) expect(Math.abs(bold - plain)).toBeLessThan(0.5);
});
