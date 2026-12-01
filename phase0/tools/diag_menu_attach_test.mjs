// 菜单流挂载实验：点"+" → 上传文件菜单项 → filechooser 设文件 → 观察 chip → 恢复现场
import { chromium } from "playwright";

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

// ① 打开 + 菜单
const plus = page.locator('button[aria-label*="添加文件"], button[aria-label*="Attach"], button[aria-label*="上传"]').first();
const plusCount = await plus.count();
console.log("PLUS_BUTTON_COUNT:", plusCount);
if (plusCount === 0) { console.log("ABORT"); await browser.close(); process.exit(0); }
await plus.click();
await page.waitForTimeout(1200);

// ② 枚举菜单项
const items = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll('[role="menuitem"], [role="menu"] button, [role="dialog"] button').forEach(el => {
    const t = (el.textContent || "").trim();
    if (t && t.length < 30 && el.offsetParent) out.push(t);
  });
  return out;
});
console.log("MENU_ITEMS:", JSON.stringify(items));

// ③ 点上传项并接 filechooser
const uploadItem = page.locator('[role="menuitem"], [role="menu"] button, [role="dialog"] button')
  .filter({ hasText: /上传文件|添加文件|上传|Upload file/i }).first();
const upCount = await uploadItem.count();
console.log("UPLOAD_ITEM_COUNT:", upCount);
if (upCount === 0) {
  await page.keyboard.press("Escape");
  console.log("NO_UPLOAD_ITEM — 菜单已Esc关闭");
  await browser.close(); process.exit(0);
}

let chooserError = null;
const [chooser] = await Promise.all([
  page.waitForEvent("filechooser", { timeout: 8000 }).catch(e => { chooserError = e.message.split("\n")[0]; return null; }),
  uploadItem.click(),
]);
console.log("FILECHOOSER:", chooser ? "RECEIVED" : ("NOT_RECEIVED: " + chooserError));
if (!chooser) {
  await page.keyboard.press("Escape");
  await browser.close(); process.exit(0);
}
await chooser.setFiles(FILE);

// ④ 观察 chip 45s
const t0 = Date.now();
let chipSeen = false, firstSeen = -1;
while (Date.now() - t0 < 45000) {
  const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
  if (bodyText.includes(FNAME)) { chipSeen = true; firstSeen = Date.now() - t0; break; }
  await page.waitForTimeout(1000);
}
console.log(JSON.stringify({ chipSeen, firstSeenMs: firstSeen, elapsedMs: Date.now() - t0 }));
console.log("UPLOAD_RESPONSES:", JSON.stringify(uploadResponses));

// ⑤ 恢复现场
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
