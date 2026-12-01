// 诊断：全量枚举 aria-label/文案含 上传/文件/attach/file 的可见元素，定位新上传入口
import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const inv = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll("*").forEach(el => {
    const aria = (el.getAttribute && el.getAttribute("aria-label")) || "";
    const tt = (el.getAttribute && (el.getAttribute("data-testid") || el.getAttribute("title"))) || "";
    const txt = (el.tagName === "BUTTON" || el.tagName === "A") ? (el.textContent || "").trim().slice(0, 30) : "";
    if (/上传|附加|附件|文件|attach|upload|file/i.test(aria + " " + tt + " " + txt)) {
      const r = el.getBoundingClientRect();
      out.push({
        tag: el.tagName.toLowerCase(),
        aria: aria || null,
        tid: tt || null,
        txt: txt || null,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      });
    }
  });
  // 去重：同 aria+tag 只留首个
  const seen = new Set();
  return out.filter(x => { const k = x.tag + "|" + (x.aria || "") + "|" + (x.txt || ""); if (seen.has(k)) return false; seen.add(k); return true; });
});
console.log(JSON.stringify(inv, null, 1));
await browser.close();
