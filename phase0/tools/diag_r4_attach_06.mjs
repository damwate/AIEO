// R4 附件挂载诊断#6：①files赋值失败点细查（dt长度/异常捕获）②paste事件挂载路线（ClipboardEvent+DataTransfer）。
// 只挂载试验，禁发送；结束清态。CONV_UUID=6b093fa6…；MARKER=[R4ATTACH-DIAG6-20261128]。
import { chromium } from "playwright";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CONV_UUID = "6b093fa6-b4bc-83ec-83da-4f284d068df3";
const ZIP = "D:/AIEO/basic/tasks/b-20261127-bms-production-triage/evidence/task1-r4-review.zip";
const FNAME = "task1-r4-review.zip";
const B64 = readFileSync(ZIP).toString("base64");
const OUT_DIR = join(process.cwd(), "phase0", "logs",
  `diag-r4-attach-06-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "diag_r4_attach_06" });
let browser;
const report = { conv_uuid: CONV_UUID, marker: "[R4ATTACH-DIAG6-20261128]", ua: null, steps: [] };
const composerOf = (page) => page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
try {
  browser = await chromium.connectOverCDP("http://127.0.0.1:9303");
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error("会话页未找到");
  const composer = composerOf(page);
  await composer.waitFor({ state: "visible", timeout: 10000 });
  const form = composer.locator("xpath=ancestor::form").first();
  report.ua = await page.evaluate(() => navigator.userAgent);

  // 1) files赋值失败点细查
  const probe = await page.evaluate(() => {
    const el = document.querySelector('input[aria-label="附加文件"]');
    if (!el) return { missing: true };
    const dt = new DataTransfer();
    let fileErr = null, dtLen = 0;
    let f;
    try { f = new File(["hello"], "probe.txt", { type: "text/plain" }); } catch (e) { fileErr = String(e); }
    try { dt.items.add(f); } catch (e) { fileErr = String(e); }
    dtLen = dt.files.length;
    let assignErr = null;
    el.disabled = false;
    try { el.files = dt.files; } catch (e) { assignErr = String(e); }
    return { dtLen, fileErr, assignErr, lenAfter: el.files.length, disabledNow: el.disabled,
      ctorOK: typeof File, dtOK: typeof DataTransfer, ceOK: typeof ClipboardEvent };
  });
  report.steps.push({ step: 1, name: "assign_probe", probe });

  // 2) paste路线：真实zip字节→File→DataTransfer→ClipboardEvent('paste')派发到composer
  let pasteResult = null;
  if (probe.ceOK === "function") {
    pasteResult = await page.evaluate((b64) => {
      const target = document.querySelector('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea');
      if (!target) return { missing: true };
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], "task1-r4-review.zip", { type: "application/zip" });
      const dt = new DataTransfer();
      dt.items.add(file);
      const ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt });
      target.dispatchEvent(ev);
      return { dispatched: true, dtLen: dt.files.length };
    }, B64);
    report.steps.push({ step: 2, name: "paste_dispatch", paste: pasteResult });
  }

  // 3) 25s轮询chip
  let chipOk = false;
  for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(1500);
    const formText = (await form.innerText().catch(() => "")) || "";
    if (i % 6 === 0) report.steps.push({ step: 3, poll: i, chip: formText.includes(FNAME), formHead: formText.slice(0, 100) });
    if (formText.includes(FNAME)) { chipOk = true; report.steps.push({ step: 3, poll: i, chip: true }); break; }
  }
  report.chip_ok = chipOk;

  // 4) 清态
  await page.keyboard.press("Escape").catch(() => {});
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(4000);
  report.cleaned = "escape+reloaded";
} catch (e) {
  report.error = String(e && e.stack || e).slice(0, 900);
} finally {
  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 3200));
  if (browser) await browser.close().catch(() => {});
  lock.release();
}
