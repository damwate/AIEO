// 诊断：DataTransfer drop 拖放挂载实验（等效用户拖文件入 composer），45s 观察 chip + 上传请求，之后恢复现场
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const FILE = "D:\\javacode\\yotin\\document\\01_业务功能\\04_变更与结算专题\\销售提成-9月-签字版新.xlsx";
const FNAME = "销售提成-9月-签字版新.xlsx";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const uploadResponses = [];
page.on("response", r => {
  if (/upload/i.test(r.url()) && r.request().method() === "POST") {
    uploadResponses.push({ status: r.status(), url: r.url().slice(0, 110) });
  }
});

const comp = page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
await comp.waitFor({ state: "visible", timeout: 10000 });
console.log("COMPOSER_EMPTY:", ((await comp.innerText()) || "").trim() === "");

const b64 = readFileSync(FILE).toString("base64");
const dropResult = await page.evaluate(async (payload) => {
  const bytes = Uint8Array.from(atob(payload.b64), c => c.charCodeAt(0));
  const file = new File([bytes], payload.name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const dt = new DataTransfer();
  dt.items.add(file);
  const target = document.querySelector('[aria-label="询问 ChatGPT"], #prompt-textarea');
  if (!target) return { dropped: false, reason: "no target" };
  const box = target.closest("form") || target.parentElement || target;
  const opts = { bubbles: true, cancelable: true, dataTransfer: dt };
  for (const type of ["dragenter", "dragover", "drop"]) {
    box.dispatchEvent(new DragEvent(type, opts));
  }
  return { dropped: true, name: file.name, size: file.size };
}, { b64, name: FNAME });
console.log("DROP_RESULT:", JSON.stringify(dropResult));

const t0 = Date.now();
let chipSeen = false, firstSeen = -1;
while (Date.now() - t0 < 45000) {
  const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
  if (bodyText.includes(FNAME)) { chipSeen = true; firstSeen = Date.now() - t0; break; }
  await page.waitForTimeout(1000);
}
console.log(JSON.stringify({ chipSeen, firstSeenMs: firstSeen, elapsedMs: Date.now() - t0 }));
console.log("UPLOAD_RESPONSES:", JSON.stringify(uploadResponses));

if (chipSeen) {
  const rm = page.locator('button[aria-label*="移除"], button[aria-label*="删除"], button[aria-label*="Remove"]').first();
  if (await rm.count() > 0) {
    await rm.click();
    await page.waitForTimeout(1500);
    const bt = (await page.evaluate(() => document.body.innerText)) || "";
    console.log("CHIP_REMOVED:", !bt.includes(FNAME));
  } else console.log("CHIP_REMOVE_BUTTON_NOT_FOUND");
}
await browser.close();
