import { test, expect } from "@playwright/test";
import { launch } from "./support/app";

// Scrolling one split pane moves the other the same way, without jumping back
// and forth inside blocks that span several source lines.

const A = "/docs/a.md";
const lines = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("\n");
const DOCS: Record<string, string> = {
  tables: `intro\n\n${`| a | b |\n| --- | --- |\n${lines(15, (i) => `| ${i} | v |`)}\n\n`.repeat(6)}`,
  lists: `${lines(15, (i) => `- item ${i}`)}\n\ntext\n\n`.repeat(6),
  "code blocks": `\`\`\`js\n${lines(20, (i) => `const a${i} = 1;`)}\n\`\`\`\n\n`.repeat(6),
  "wrapped paragraphs": `${lines(6, (i) => `line ${i} of a paragraph with some words in it.`)}\n\n`.repeat(20),
};

for (const [name, body] of Object.entries(DOCS)) {
  for (const driver of ["editor", "preview"] as const) {
    test(`${name}: scrolling the ${driver} moves the other pane steadily`, async ({ page }) => {
      await launch(page, { files: { [A]: body }, openAtLaunch: [A] });
      await page.getByRole("button", { name: "Split", exact: true }).click();
      await expect(page.locator("main.split-preview [data-source-line]").first()).toBeVisible();
      await page.waitForTimeout(300);

      const moves = await page.evaluate(async (driver) => {
        const editor = document.querySelector("textarea.editor")!;
        const preview = document.querySelector("main.split-preview")!;
        const [from, to] = driver === "editor" ? [editor, preview] : [preview, editor];
        const out: number[] = [];
        for (let y = 10; y <= 1000; y += 10) {
          const before = to.scrollTop;
          from.scrollTop = y;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          out.push(to.scrollTop - before);
        }
        return out;
      }, driver);

      expect(Math.min(...moves)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...moves)).toBeLessThan(60);
      expect(moves.reduce((a, b) => a + b, 0)).toBeGreaterThan(300);
    });
  }
}
