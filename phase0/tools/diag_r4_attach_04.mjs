// R4 附件挂载诊断#4：DOM层解除input禁用→setInputFiles→chip验证。只挂载试验，禁发送；结束清态。
// CONV_UUID=6b093fa6…；MARKER=[R4ATTACH-DIAG4-20261128]；FAILED_DIR=dispatch-2026-11-28T03-34-03。
import { chromium } from "playwright";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CONV_UUID = "6b093fa6-b4bc-83ec-83da-4f284d068df3";
const ZIP = "D:/AIEO/basic/tasks/b-20261127-bms-production-triage/evidence/task1-r4-review.zip";
const FNAME = "task1-r4-review.zip";
const OUT_DIR = join(process.cwd(), "phase0", "logs",
  `diag-r4-attach-04-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "diag_r4_attach_04" });
let browser;
const report = { conv_uuid: CONV_UUID, marker: "[R4ATTACH-DIAG4-20261128]", steps: [] };
const composerOf = (page) => page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
try {
  browser = await chromium.connectOverCDP("http://127.0.0.1:9303");
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error("会话页未找到");
  const composer = composerOf(page);
  await composer.waitFor({ state: "visible", timeout: 10000 });
  const form = composer.locator("xpath=ancestor::form").first();

  // 1) DOM解禁：disabled=false + 去hidden
  const unlocked = await page.evaluate(() => {
    const el = document.querySelector('input[aria-label="附加文件"]');
    if (!el) return { missing: true };
    el.disabled = false;
    el.classList.remove("hidden");
    return { disabled: el.disabled, className: el.className.slice(0, 50) };
  });
  report.steps.push({ step: 1, name: "dom_unlock_input", unlocked });

  // 2) 立即setInputFiles
  await page.locator('input[aria-label="附加文件"]').first().setInputFiles(ZIP);
  report.steps.push({ step: 2, name: "setInputFiles_after_unlock" });

  // 3) 20s轮询chip + input状态回读
  let chipOk = false;
  for (let i = 0; i < 13; i++) {
    await page.waitForTimeout(1500);
    const formText = (await form.innerText().catch(() => "")) || "";
    const st = await page.evaluate(() => {
      const el = document.querySelector('input[aria-label="附加文件"]');
      return el ? { disabled: el.disabled, files: [...el.files].map((f) => f.name) } : null;
    });
    if (i === 0 || i === 4) report.steps.push({ step: 3, poll: i, chip: formText.includes(FNAME), input: st });
    if (formText.includes(FNAME)) { chipOk = true; report.steps.push({ step: 3, poll: i, chip: true, input: st }); break; }
  }
  report.chip_ok = chipOk;
  writeFileSync(join(OUT_DIR, "form-after4.html"), await form.evaluate((el) => el.outerHTML).catch(() => "DUMP_FAIL"));

  // 4) 清态
  await page.keyboard.press("Escape").catch(() => {});
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(4000);
  report.cleaned = "escape+reloaded";
} catch (e) {
  report.error = String(e && e.stack || e).slice(0, 900);
} finally {
  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 2600));
  if (browser) await browser.close().catch(() => {});
  lock.release();
}
