// 受控挂载实验：验证 chip 是否出现、form 祖先是否存在、上传接口响应；结束后移除 chip 恢复现场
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
    uploadResponses.push({ status: r.status(), url: r.url().slice(0, 120) });
  }
});

const comp = page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
await comp.waitFor({ state: "visible", timeout: 10000 });
const compTxt = ((await comp.innerText()) || "").trim();
console.log("COMPOSER_EMPTY:", compTxt === "");

// ① form 祖先存在性
const formLoc = comp.locator("xpath=ancestor::form").first();
const formCount = await formLoc.count();
console.log("ANCESTOR_FORM_COUNT:", formCount);

// ② file input 选择器命中
const fileInput = page.locator('input[aria-label="附加文件"]').first();
const inputCount = await fileInput.count();
console.log("FILE_INPUT_COUNT:", inputCount);
if (inputCount === 0) { console.log("ABORT: 选择器未命中"); await browser.close(); process.exit(0); }

// ③ 挂载并观察 45s
await fileInput.setInputFiles(FILE);
const t0 = Date.now();
let chipInForm = false, chipInBody = false, firstSeen = -1;
while (Date.now() - t0 < 45000) {
  const formText = formCount > 0 ? ((await formLoc.innerText().catch(() => "")) || "") : "";
  const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
  if (!chipInForm && formText.includes(FNAME)) { chipInForm = true; firstSeen = Date.now() - t0; }
  if (!chipInBody && bodyText.includes(FNAME)) chipInBody = true;
  if (chipInForm && chipInBody) break;
  await page.waitForTimeout(1000);
}
console.log(JSON.stringify({ chipInForm, chipInBody, firstSeenMs: firstSeen, elapsedMs: Date.now() - t0 }));
console.log("UPLOAD_RESPONSES:", JSON.stringify(uploadResponses));

await page.screenshot({ path: "C:/Users/youting/AppData/Local/Temp/zcode_xlsx_build/diag_mount.png", fullPage: false });

// ④ 恢复现场：移除 chip（若出现）
if (chipInBody) {
  const rm = page.locator('button[aria-label*="移除"], button[aria-label*="删除"], button[aria-label*="Remove"]').first();
  const rmCount = await rm.count();
  if (rmCount > 0) {
    await rm.click();
    await page.waitForTimeout(1500);
    const bodyText2 = (await page.evaluate(() => document.body.innerText)) || "";
    console.log("CHIP_REMOVED:", !bodyText2.includes(FNAME));
  } else {
    console.log("CHIP_REMOVE_BUTTON_NOT_FOUND — 现场保留 chip，需人工处理");
  }
}
await browser.close();
