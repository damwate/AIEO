// 重载会话页 → 重建应用状态 → 复跑受控挂载实验（45s 观察 + 恢复现场）
import { chromium } from "playwright";

const FILE = "D:\\javacode\\yotin\\document\\01_业务功能\\04_变更与结算专题\\销售提成-9月-签字版新.xlsx";
const FNAME = "销售提成-9月-签字版新.xlsx";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const uploadResponses = [];
page.on("response", r => {
  if (/upload|files/i.test(r.url()) && r.request().method() === "POST") {
    uploadResponses.push({ status: r.status(), url: r.url().slice(0, 110) });
  }
});

console.log("RELOADING:", page.url());
await page.reload({ waitUntil: "domcontentloaded" });
const comp = page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
await comp.waitFor({ state: "visible", timeout: 30000 });
await page.waitForTimeout(2000); // 等应用完全水合
console.log("RELOADED_OK");

const compTxt = ((await comp.innerText()) || "").trim();
console.log("COMPOSER_EMPTY:", compTxt === "");
const formCount = await comp.locator("xpath=ancestor::form").count();
console.log("ANCESTOR_FORM_COUNT:", formCount);

await page.locator('input[aria-label="附加文件"]').first().setInputFiles(FILE);
const t0 = Date.now();
let chipInForm = false, chipInBody = false, firstSeen = -1;
while (Date.now() - t0 < 45000) {
  const formText = formCount > 0 ? ((await comp.locator("xpath=ancestor::form").first().innerText().catch(() => "")) || "") : "";
  const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
  if (!chipInForm && formText.includes(FNAME)) { chipInForm = true; firstSeen = Date.now() - t0; }
  if (!chipInBody && bodyText.includes(FNAME)) chipInBody = true;
  if (chipInForm && chipInBody) break;
  await page.waitForTimeout(1000);
}
console.log(JSON.stringify({ chipInForm, chipInBody, firstSeenMs: firstSeen, elapsedMs: Date.now() - t0 }));
console.log("UPLOAD_RESPONSES:", JSON.stringify(uploadResponses));

if (chipInBody) {
  const rm = page.locator('button[aria-label*="移除"], button[aria-label*="删除"], button[aria-label*="Remove"]').first();
  if (await rm.count() > 0) {
    await rm.click();
    await page.waitForTimeout(1500);
    const bt = (await page.evaluate(() => document.body.innerText)) || "";
    console.log("CHIP_REMOVED:", !bt.includes(FNAME));
  } else console.log("CHIP_REMOVE_BUTTON_NOT_FOUND");
} else {
  await page.screenshot({ path: "C:/Users/youting/AppData/Local/Temp/zcode_xlsx_build/diag_after_reload.png" });
}
await browser.close();
