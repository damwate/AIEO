// 点"+"后全量 dump 可见菜单按钮（不限 role），随后 Esc 关闭
import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const plus = page.locator('button[aria-label*="添加文件"], button[aria-label*="Attach"], button[aria-label*="上传"]').first();
await plus.waitFor({ state: "visible", timeout: 10000 });

const before = await page.evaluate(() => document.querySelectorAll("button").length);
await plus.click();
await page.waitForTimeout(1500);
const after = await page.evaluate(() => document.querySelectorAll("button").length);
console.log("BUTTONS before/after:", before, after);

const dump = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll("button, a, [role='menuitem'], [role='option'], li").forEach(el => {
    if (!el.offsetParent && el.getBoundingClientRect().width === 0) return;
    const t = (el.textContent || "").trim().replace(/\s+/g, " ");
    if (t && t.length < 40) out.push({ tag: el.tagName.toLowerCase(), aria: el.getAttribute("aria-label"), text: t.slice(0, 40) });
  });
  return out;
});
console.log("VISIBLE_ITEMS:", JSON.stringify(dump, null, 1));
await page.screenshot({ path: "C:/Users/youting/AppData/Local/Temp/zcode_xlsx_build/diag_menu_open.png" });
await page.keyboard.press("Escape");
await browser.close();
