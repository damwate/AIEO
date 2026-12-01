// R4 附件挂载 fail-closed 诊断（L-018 精神：先诊断不盲试）。只挂载试验，禁发送；结束 reload 清态。
// 三参数：CONV_UUID=6b093fa6-b4bc-83ec-83da-4f284d068df3；MARKER=[R4ATTACH-DIAG-20261128]（仅内部记录，不发送）；
// FAILED_DIR=phase0/logs/dispatch-2026-11-28T03-34-03（+03-32-15，两次同因）。
import { chromium } from "playwright";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CONV_UUID = "6b093fa6-b4bc-83ec-83da-4f284d068df3";
const ZIP = "D:/AIEO/basic/tasks/b-20261127-bms-production-triage/evidence/task1-r4-review.zip";
const FNAME = "task1-r4-review.zip";
const OUT_DIR = join(process.cwd(), "phase0", "logs",
  `diag-r4-attach-01-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "diag_r4_attach_01" });
let browser;
const report = { conv_uuid: CONV_UUID, marker: "[R4ATTACH-DIAG-20261128]", failed_dir: "dispatch-2026-11-28T03-34-03", steps: [] };
const formOf = async (page) => {
  const c = page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
  await c.waitFor({ state: "visible", timeout: 10000 });
  return { composer: c, form: c.locator("xpath=ancestor::form").first() };
};
try {
  browser = await chromium.connectOverCDP("http://127.0.0.1:9303");
  const ctx = browser.contexts()[0];
  let page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error("会话页未找到: " + ctx.pages().map((p) => p.url()).join(" | "));
  report.url = page.url();

  // 1) 挂载前快照：form 存在性、input[aria-label=附加文件] 属性
  let { form } = await formOf(page);
  const inputInfo = await page.evaluate(() => {
    const el = document.querySelector('input[aria-label="附加文件"]');
    if (!el) return { exists: false };
    return { exists: true, accept: el.getAttribute("accept"), multiple: el.multiple,
      ariaLabel: el.getAttribute("aria-label"), formOwner: !!el.closest("form") };
  });
  report.steps.push({ step: 1, name: "before", input: inputInfo,
    formText: (await form.innerText().catch(() => "")).slice(0, 500) });
  writeFileSync(join(OUT_DIR, "form-before.html"), await form.evaluate((el) => el.outerHTML).catch(() => "DUMP_FAIL"));

  // 2) 挂载试验：setInputFiles（不发送）
  const fileInput = page.locator('input[aria-label="附加文件"]').first();
  await fileInput.setInputFiles(ZIP);
  report.steps.push({ step: 2, name: "setInputFiles_done", zip: FNAME });

  // 3) 15s 轮询：form 内文本 / 页面级文本 / input.files 实况
  let chipForm = false, chipPage = false, pollLog = [];
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(1500);
    const formText = (await form.innerText().catch(() => "ERR")) || "";
    const pageText = (await page.innerText("body").catch(() => "ERR")) || "";
    const filesInfo = await page.evaluate(() => {
      const el = document.querySelector('input[aria-label="附加文件"]');
      const fs = el && el.files ? [...el.files].map((f) => `${f.name}:${f.size}B`) : [];
      const chips = [...document.querySelectorAll('[data-testid^="attachment"], [class*="attachment" i], [class*="file-chip" i]')]
        .map((n) => (n.textContent || "").slice(0, 80)).filter(Boolean);
      const toast = [...document.querySelectorAll('[role="alert"], [class*="error" i]')]
        .map((n) => (n.textContent || "").slice(0, 120)).filter(Boolean);
      return { files: fs, chipCandidates: chips.slice(0, 5), alerts: toast.slice(0, 3) };
    });
    pollLog.push({ t: i, formHasName: formText.includes(FNAME), pageHasName: pageText.includes(FNAME), ...filesInfo });
    if (formText.includes(FNAME)) { chipForm = true; break; }
    if (pageText.includes(FNAME)) { chipPage = true; break; }
  }
  report.steps.push({ step: 3, name: "poll_15s", chip_in_form: chipForm, chip_in_page: chipPage, polls: pollLog });
  writeFileSync(join(OUT_DIR, "form-after.html"), await form.evaluate((el) => el.outerHTML).catch(() => "DUMP_FAIL"));

  // 4) 清态：reload，不发送任何内容
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(5000);
  report.cleaned = "reloaded";
} catch (e) {
  report.error = String(e && e.stack || e);
} finally {
  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  console.log("OUT_DIR=" + OUT_DIR);
  console.log(JSON.stringify(report, null, 2).slice(0, 3000));
  if (browser) await browser.close().catch(() => {});
  lock.release();
}
