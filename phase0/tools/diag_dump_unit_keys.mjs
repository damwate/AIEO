// 只读探针 v2：dump 当前会话全部物化 unit 的真实 key + 角色 + 文本头，定位 R7 user/assistant 真实键
import { chromium } from "playwright";

const CONV_UUID = "6b0bd3b4-6a10-83ee-a7ad-e69a02aecf15";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const ctx = browser.contexts()[0];
const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
if (!page) { console.log("NO_PAGE"); process.exit(0); }

const dump = await page.evaluate(() => {
  return [...document.querySelectorAll("[data-content-search-unit-key]")].map((u) => ({
    key: u.getAttribute("data-content-search-unit-key"),
    text: (u.innerText || "").replace(/\s+/g, " ").slice(0, 60),
  }));
});
console.log(JSON.stringify(dump, null, 1));
await browser.close();
