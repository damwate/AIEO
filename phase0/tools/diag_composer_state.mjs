// 只读诊断：连接 gpt-poc Chrome (CDP 9222)，截屏并提取 composer/附件chip 状态，不做任何点击输入
import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const pg = pages.find(p => p.url().includes("chatgpt.com"));
if (!pg) { console.log("NO_CHATGPT_PAGE; pages:", pages.map(p => p.url())); process.exit(0); }
console.log("URL:", pg.url());

// composer 区域：prosemirror 编辑器
const comp = pg.locator("div[contenteditable='true']").last();
let compInfo = "NO_COMPOSER";
try {
  await comp.waitFor({ state: "visible", timeout: 5000 });
  const txt = await comp.innerText();
  compInfo = JSON.stringify({ innerText: txt, len: txt.length });
} catch (e) { compInfo = "NO_COMPOSER_VISIBLE: " + e.message.split("\n")[0]; }
console.log("COMPOSER:", compInfo);

// 附件 chip 相关元素探测（只读枚举）
const probe = await pg.evaluate(() => {
  const out = { chips: [], fileInput: false, buttons: [] };
  document.querySelectorAll("[data-testid], input[type='file']").forEach(el => {
    const tid = el.getAttribute("data-testid") || "";
    if (/upload|attachment|file|chip/i.test(tid)) {
      out.chips.push({ tid, text: (el.textContent || "").slice(0, 80), visible: !!el.offsetParent });
    }
    if (el.tagName === "INPUT" && el.type === "file") out.fileInput = true;
  });
  document.querySelectorAll("button").forEach(b => {
    const aria = b.getAttribute("aria-label") || "";
    if (/附件|attach|添加文件|upload/i.test(aria)) out.buttons.push({ aria, disabled: b.disabled });
  });
  return out;
});
console.log("PROBE:", JSON.stringify(probe, null, 1));

await pg.screenshot({ path: "C:/Users/youting/AppData/Local/Temp/zcode_xlsx_build/diag_composer.png", fullPage: false });
console.log("SCREENSHOT saved");
await browser.close();
