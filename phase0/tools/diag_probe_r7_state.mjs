// 只读探针：当前会话尾部 unit 状态 + 生成/工具活动证据（不发送、不点击）
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const CONV_UUID = "6b0bd3b4-6a10-83ee-a7ad-e69a02aecf15";
const OUT = "C:/Users/youting/AppData/Local/Temp/zcode_xlsx_build/probe_r7_state.png";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const ctx = browser.contexts()[0];
const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
if (!page) { console.log("NO_PAGE"); process.exit(0); }

const state = await page.evaluate(() => {
  const units = [...document.querySelectorAll("[data-content-search-unit-key]")];
  const tail = units.slice(-4).map(u => {
    const key = u.getAttribute("data-content-search-unit-key") || "";
    const text = (u.innerText || "").replace(/\s+/g, " ").slice(0, 150);
    return { key: key.slice(-40), text };
  });
  const allButtons = [...document.querySelectorAll("button")].map(b => (b.getAttribute("aria-label") || "")).filter(t => /停止|Stop|停止流/i.test(t));
  const bodyText = document.body.innerText;
  return {
    unitCount: units.length,
    tail,
    stopButtons: allButtons,
    hasThinkingMarker: /正在思考|Thinking|正在搜索|正在读取|Searching|Reading files|正在打开|GitHub/.test(bodyText.slice(-4000)),
    tailText: bodyText.slice(-800),
  };
});
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: OUT, fullPage: false });
writeFileSync("C:/Users/youting/AppData/Local/Temp/zcode_xlsx_build/probe_r7_state.txt", JSON.stringify(state, null, 1), "utf8");
await browser.close();
