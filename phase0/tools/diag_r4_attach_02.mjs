// R4 附件挂载诊断#2：走真实用户路径（点击"添加文件等内容"→filechooser→setFiles→chip验证）。
// 只挂载试验，禁发送；结束清态。CONV_UUID=6b093fa6…；MARKER=[R4ATTACH-DIAG2-20261128]；FAILED_DIR=dispatch-2026-11-28T03-34-03。
import { chromium } from "playwright";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CONV_UUID = "6b093fa6-b4bc-83ec-83da-4f284d068df3";
const ZIP = "D:/AIEO/basic/tasks/b-20261127-bms-production-triage/evidence/task1-r4-review.zip";
const FNAME = "task1-r4-review.zip";
const OUT_DIR = join(process.cwd(), "phase0", "logs",
  `diag-r4-attach-02-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "diag_r4_attach_02" });
let browser;
const report = { conv_uuid: CONV_UUID, marker: "[R4ATTACH-DIAG2-20261128]", steps: [] };
const composerOf = (page) => page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
try {
  browser = await chromium.connectOverCDP("http://127.0.0.1:9303");
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error("会话页未找到");
  const composer = composerOf(page);
  await composer.waitFor({ state: "visible", timeout: 10000 });
  const form = composer.locator("xpath=ancestor::form").first();

  // 1) 点击 attach 按钮，抢 filechooser 事件（若按钮先弹菜单，补点"上传文件"菜单项）
  let chooser = null, menuDump = null;
  try {
    const cPromise = page.waitForEvent("filechooser", { timeout: 6000 });
    await page.locator('[aria-label="添加文件等内容"]').first().click();
    chooser = await cPromise;
    report.steps.push({ step: 1, name: "direct_filechooser", opened: true });
  } catch (e) {
    // 可能是菜单而非直接chooser：dump菜单项
    await page.waitForTimeout(800);
    const items = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"], [role="menu"] button, [class*="menu" i] button')]
      .map((n) => (n.getAttribute("aria-label") || n.textContent || "").trim()).filter(Boolean).slice(0, 12));
    menuDump = items;
    report.steps.push({ step: 1, name: "menu_instead", error: String(e).split("\n")[0], items });
    const upload = page.getByRole("menuitem", { name: /上传|文件|Upload|File/ }).first();
    const cPromise2 = page.waitForEvent("filechooser", { timeout: 6000 });
    await upload.click({ timeout: 5000 });
    chooser = await cPromise2;
    report.steps.push({ step: 2, name: "menu_filechooser", opened: true });
  }

  // 2) setFiles（filechooser 路由对 hidden/disabled input 有效）
  await chooser.setFiles(ZIP);
  report.steps.push({ step: 3, name: "setFiles_done", zip: FNAME });

  // 3) 20s 轮询 chip + 发送键状态
  let chipOk = false, polls = [];
  for (let i = 0; i < 13; i++) {
    await page.waitForTimeout(1500);
    const formText = (await form.innerText().catch(() => "")) || "";
    const sendReady = await page.evaluate(() => {
      const b = document.querySelector('button[data-testid="send-button"]');
      return b ? { disabled: b.disabled, ariaDisabled: b.getAttribute("aria-disabled") } : null;
    });
    polls.push({ t: i, chip: formText.includes(FNAME), formHead: formText.slice(0, 120), send: sendReady });
    if (formText.includes(FNAME)) { chipOk = true; break; }
  }
  report.steps.push({ step: 4, name: "poll_20s", chip_ok: chipOk, polls: polls.slice(-4) });
  writeFileSync(join(OUT_DIR, "form-after2.html"), await form.evaluate((el) => el.outerHTML).catch(() => "DUMP_FAIL"));

  // 4) 清态：reload（不发送）
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(4000);
  report.cleaned = "reloaded";
} catch (e) {
  report.error = String(e && e.stack || e).slice(0, 800);
} finally {
  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 2600));
  if (browser) await browser.close().catch(() => {});
  lock.release();
}
