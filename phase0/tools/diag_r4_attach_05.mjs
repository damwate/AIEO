// R4 附件挂载诊断#5：同节点JS注入（DataTransfer+File+change事件），zip字节经base64传入；排除CDP/节点错位变量。
// 只挂载试验，禁发送；结束清态。CONV_UUID=6b093fa6…；MARKER=[R4ATTACH-DIAG5-20261128]。
import { chromium } from "playwright";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CONV_UUID = "6b093fa6-b4bc-83ec-83da-4f284d068df3";
const ZIP = "D:/AIEO/basic/tasks/b-20261127-bms-production-triage/evidence/task1-r4-review.zip";
const FNAME = "task1-r4-review.zip";
const B64 = readFileSync(ZIP).toString("base64");
const OUT_DIR = join(process.cwd(), "phase0", "logs",
  `diag-r4-attach-05-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "diag_r4_attach_05" });
let browser;
const report = { conv_uuid: CONV_UUID, marker: "[R4ATTACH-DIAG5-20261128]", steps: [] };
const composerOf = (page) => page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
try {
  browser = await chromium.connectOverCDP("http://127.0.0.1:9303");
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error("会话页未找到");
  const composer = composerOf(page);
  await composer.waitFor({ state: "visible", timeout: 10000 });
  const form = composer.locator("xpath=ancestor::form").first();

  // 0) 全部file input盘点
  const inventory = await page.evaluate(() =>
    [...document.querySelectorAll('input[type="file"]')].map((el) => ({
      label: el.getAttribute("aria-label"), disabled: el.disabled, hidden: el.className.includes("hidden"),
      inForm: !!el.closest("form"), id: el.id,
    })));
  report.steps.push({ step: 0, name: "input_inventory", inventory });

  // 1) 同节点注入：解锁+File构建+files赋值+事件派发，一次evaluate完成
  const inject = await page.evaluate((b64) => {
    const el = document.querySelector('input[aria-label="附加文件"]');
    if (!el) return { missing: true };
    el.disabled = false;
    el.classList.remove("hidden");
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], "task1-r4-review.zip", { type: "application/zip" });
    const dt = new DataTransfer();
    dt.items.add(file);
    el.files = dt.files;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { setLen: el.files.length, name: el.files[0] && el.files[0].name, size: el.files[0] && el.files[0].size };
  }, B64);
  report.steps.push({ step: 1, name: "same_node_inject", inject });

  // 2) 20s轮询chip
  let chipOk = false;
  for (let i = 0; i < 13; i++) {
    await page.waitForTimeout(1500);
    const formText = (await form.innerText().catch(() => "")) || "";
    if (i % 5 === 0) report.steps.push({ step: 2, poll: i, chip: formText.includes(FNAME), formHead: formText.slice(0, 100) });
    if (formText.includes(FNAME)) { chipOk = true; report.steps.push({ step: 2, poll: i, chip: true }); break; }
  }
  report.chip_ok = chipOk;

  // 3) 清态
  await page.keyboard.press("Escape").catch(() => {});
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(4000);
  report.cleaned = "escape+reloaded";
} catch (e) {
  report.error = String(e && e.stack || e).slice(0, 900);
} finally {
  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 3000));
  if (browser) await browser.close().catch(() => {});
  lock.release();
}
