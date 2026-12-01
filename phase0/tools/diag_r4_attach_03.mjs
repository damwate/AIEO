// R4 附件挂载诊断#3：点attach按钮后dump真实弹层结构+input enable状态变化；找到真实菜单项并完成挂载验证。
// 只挂载试验，禁发送；结束Escape+reload清态。CONV_UUID=6b093fa6…；MARKER=[R4ATTACH-DIAG3-20261128]。
import { chromium } from "playwright";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CONV_UUID = "6b093fa6-b4bc-83ec-83da-4f284d068df3";
const ZIP = "D:/AIEO/basic/tasks/b-20261127-bms-production-triage/evidence/task1-r4-review.zip";
const FNAME = "task1-r4-review.zip";
const OUT_DIR = join(process.cwd(), "phase0", "logs",
  `diag-r4-attach-03-${new Date().toISOString().replace(/[:.]/g, "-")}`);
mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "diag_r4_attach_03" });
let browser;
const report = { conv_uuid: CONV_UUID, marker: "[R4ATTACH-DIAG3-20261128]", steps: [] };
const composerOf = (page) => page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
const inputState = (page) => page.evaluate(() => {
  const el = document.querySelector('input[aria-label="附加文件"]');
  return el ? { disabled: el.disabled, className: el.className.slice(0, 60) } : { missing: true };
});
try {
  browser = await chromium.connectOverCDP("http://127.0.0.1:9303");
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error("会话页未找到");
  const composer = composerOf(page);
  await composer.waitFor({ state: "visible", timeout: 10000 });
  const form = composer.locator("xpath=ancestor::form").first();

  report.steps.push({ step: 0, name: "input_state_before", input: await inputState(page) });

  // 1) 点击attach按钮；宽窗截图级dump：role=dialog/menu/listbox/popover + aria属性
  await page.locator('[aria-label="添加文件等内容"]').first().click();
  await page.waitForTimeout(1200);
  report.steps.push({ step: 1, name: "input_state_after_click", input: await inputState(page) });
  const popoverDump = await page.evaluate(() => {
    const sel = '[role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"], [data-radix-popper-content-wrapper], [data-radix-menu-content]';
    return [...document.querySelectorAll(sel)].map((n) => ({
      role: n.getAttribute("role"), tag: n.tagName,
      text: (n.innerText || "").replace(/\n+/g, " | ").slice(0, 300),
      ariaLabels: [...n.querySelectorAll("button, [role=menuitem], [role=option], a")].map((b) =>
        b.getAttribute("aria-label") || (b.textContent || "").trim()).filter(Boolean).slice(0, 10),
    }));
  });
  report.steps.push({ step: 2, name: "popover_dump", popovers: popoverDump });
  writeFileSync(join(OUT_DIR, "body-after-click.html"), await page.evaluate(() => document.body.innerHTML).catch(() => "DUMP_FAIL"));

  // 2) 在弹层里找"上传/文件"可点击项并抢filechooser
  let chooser = null;
  const cPromise = page.waitForEvent("filechooser", { timeout: 6000 });
  const clicked = await page.evaluate(() => {
    const cands = [...document.querySelectorAll('[role="dialog"] button, [role="dialog"] [role="menuitem"], [role="menu"] button, [data-radix-popper-content-wrapper] button, [data-radix-popper-content-wrapper] [role="menuitem"]')];
    const hit = cands.find((b) => /上传|添加文件|文件|Upload|File/i.test((b.getAttribute("aria-label") || "") + (b.textContent || "")));
    if (hit) { hit.click(); return (hit.getAttribute("aria-label") || hit.textContent || "").trim().slice(0, 60); }
    return null;
  });
  report.steps.push({ step: 3, name: "menu_item_click", clicked });
  if (clicked) {
    try { chooser = await cPromise; report.steps.push({ step: 4, name: "filechooser", opened: true }); }
    catch (e) { report.steps.push({ step: 4, name: "filechooser", opened: false, err: String(e).split("\n")[0], input_now: await inputState(page) }); }
  } else {
    report.steps.push({ step: 3, note: "no_upload_menuitem_found" });
  }

  // 3) chooser 或直接setInputFiles（若点击后input已enable）
  let chipOk = false;
  if (chooser) {
    await chooser.setFiles(ZIP);
    report.steps.push({ step: 5, name: "setFiles_via_chooser" });
  } else {
    const st = await inputState(page);
    if (!st.disabled && !st.missing) {
      await page.locator('input[aria-label="附加文件"]').first().setInputFiles(ZIP);
      report.steps.push({ step: 5, name: "setInputFiles_now_enabled", input: st });
    } else {
      report.steps.push({ step: 5, name: "skip_mount", input: st });
    }
  }
  for (let i = 0; i < 12 && !chipOk; i++) {
    await page.waitForTimeout(1500);
    const formText = (await form.innerText().catch(() => "")) || "";
    chipOk = formText.includes(FNAME);
    if (i % 4 === 0) report.steps.push({ step: 6, poll: i, chip: chipOk, formHead: formText.slice(0, 100) });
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
  console.log(JSON.stringify(report, null, 2).slice(0, 3500));
  if (browser) await browser.close().catch(() => {});
  lock.release();
}
