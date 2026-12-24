// Drives the installed Windows app, which the e2e suite (a browser with a fake
// backend) cannot cover: node tests/smoke/windows.mjs <mdhero.exe> <output dir>
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const [exe, outDir] = process.argv.slice(2);
const out = resolve(outDir);
mkdirSync(out, { recursive: true });
const file = resolve(out, "notes.md");
writeFileSync(file, "회의록\n\n**굵은 글자** 확인\n");

const app = spawn(exe, [file], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9333" },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The whole screen: native menus are not part of the page. */
function screen(name) {
  execFileSync("powershell", ["-NoProfile", "-Command", `
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
    $i.Save('${resolve(out, name)}')`]);
}

try {
  let browser;
  for (let i = 0; !browser; i++) {
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
    } catch (e) {
      if (i === 30) throw e;
      await sleep(1000);
    }
  }
  const page = browser.contexts()[0].pages()[0];
  page.setDefaultTimeout(20000);
  await page.locator("article").waitFor();
  await page.evaluate(() => localStorage.setItem("mdhero_locale", "ko"));
  await page.reload();

  await page.getByRole("button", { name: "분할", exact: true }).click();
  const editor = page.locator("textarea.editor");
  await editor.evaluate((el) => { el.focus(); el.setSelectionRange(0, 0); });
  await page.locator('button[aria-label="제목 1"]').click();
  await page.locator(".split-preview h1").waitFor();
  await page.keyboard.press("Control+s");
  await sleep(1500);
  assert.equal(readFileSync(file, "utf8"), "# 회의록\n\n**굵은 글자** 확인\n");
  await page.screenshot({ path: resolve(out, "split.png") });

  await page.getByRole("button", { name: "보기", exact: true }).click();
  await page.locator("article h1").click({ button: "right", noWaitAfter: true, timeout: 5000 }).catch(() => {});
  await sleep(1500);
  screen("context-menu.png");
  console.log("smoke test passed");
} catch (e) {
  screen("failure.png");
  console.error(e);
  process.exitCode = 1;
} finally {
  app.kill();
  process.exit();
}
