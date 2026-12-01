// 诊断：点"+"前后按钮 diff，识别上传菜单项（只读+一次菜单开合，Esc关闭恢复）
import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const texts = () => page.evaluate(() =>
  Array.from(document.querySelectorAll("button"))
    .map(b => (b.getAttribute("aria-label") || b.textContent || "").trim().replace(/\s+/g, " "))
    .filter(t => t && t.length < 50));

const plus = page.locator('button[aria-label*="添加文件"], button[aria-label*="Attach"], button[aria-label*="上传"]').first();
await plus.waitFor({ state: "visible", timeout: 10000 });
const before = await texts();
await plus.click();
await page.waitForTimeout(1500);
const after = await texts();
const setB = new Set(before);
const added = after.filter(t => !setB.has(t));
console.log("NEW_MENU_ITEMS:", JSON.stringify(added, null, 1));
await page.keyboard.press("Escape");
await page.waitForTimeout(800);
const closed = await texts();
console.log("ESC_CLOSED:", closed.length === before.length);
await browser.close();
