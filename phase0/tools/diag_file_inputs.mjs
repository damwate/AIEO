// 只读枚举：页面全部 input[type=file] 与附件按钮结构，判断哪个是活跃入口
import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const info = await page.evaluate(() => {
  const out = { inputs: [], attachButtons: [] };
  document.querySelectorAll("input[type='file']").forEach((el, i) => {
    const r = el.getBoundingClientRect();
    out.inputs.push({
      i,
      ariaLabel: el.getAttribute("aria-label"),
      accept: (el.getAttribute("accept") || "").slice(0, 60),
      multiple: el.multiple,
      id: el.id || null,
      cls: (el.className || "").slice(0, 80),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      inForm: !!el.closest("form"),
      parentChain: (() => { let p = el.parentElement, s = []; for (let k = 0; k < 4 && p; k++) { s.push(`${p.tagName.toLowerCase()}${p.getAttribute("data-testid") ? "[" + p.getAttribute("data-testid") + "]" : ""}${p.id ? "#" + p.id : ""}`); p = p.parentElement; } return s.join(" < "); })(),
    });
  });
  document.querySelectorAll("button").forEach(b => {
    const aria = b.getAttribute("aria-label") || "";
    if (/附件|添加文件|attach/i.test(aria)) {
      const r = b.getBoundingClientRect();
      out.attachButtons.push({ aria, rect: { x: Math.round(r.x), y: Math.round(r.y) }, inForm: !!b.closest("form") });
    }
  });
  return out;
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
