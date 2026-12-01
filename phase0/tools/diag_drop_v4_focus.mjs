// 诊断 v4：先聚焦 composer 再 CDP drop，捕获预订请求体，验证"未聚焦"假设
import { chromium } from "playwright";

const FILE_PATH = "D:\\javacode\\yotin\\document\\01_业务功能\\04_变更与结算专题\\销售提成-9月-签字版新.xlsx";
const FNAME = "销售提成-9月-签字版新.xlsx";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const net = [];
page.on("request", r => {
  if (/files.*upload|upload_reservations/i.test(r.url())) {
    net.push({ phase: "req", method: r.method(), url: r.url().slice(0, 100), post: (r.postData() || "").slice(0, 400) });
  }
});
page.on("response", r => {
  if (/files|oaiusercontent/i.test(r.url())) {
    net.push({ phase: "res", status: r.status(), method: r.request().method(), url: r.url().slice(0, 100) });
  }
});

const cdp = await page.context().newCDPSession(page);
const comp = page.locator('#prompt-textarea, [aria-label="询问 ChatGPT"]').filter({ visible: true }).first();
await comp.waitFor({ state: "visible", timeout: 10000 });

// 1) 聚焦
await comp.click();
await page.waitForTimeout(1000);
const focused = await page.evaluate(() => {
  const el = document.querySelector('#prompt-textarea, [aria-label="询问 ChatGPT"]');
  return el === document.activeElement || el?.contains(document.activeElement);
});
console.log("COMPOSER_FOCUSED:", focused);

// 2) CDP drop（聚焦态）
const box = await comp.boundingBox();
const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 40);
const dragData = { items: [], files: [FILE_PATH], dragOperationsMask: 1 };
for (const type of ["dragEnter", "dragOver"]) {
  await cdp.send("Input.dispatchDragEvent", { type, x, y, data: dragData }).catch(e => console.log(type, "ERR:", e.message));
  await page.waitForTimeout(300);
}
await cdp.send("Input.dispatchDragEvent", { type: "drop", x, y, data: dragData }).catch(e => console.log("drop ERR:", e.message));
console.log("DROP_DISPATCHED(focused)");

const t0 = Date.now();
let chipSeen = false, firstSeen = -1;
while (Date.now() - t0 < 45000) {
  const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
  if (bodyText.includes(FNAME) || bodyText.includes("正在上传") || bodyText.includes("Uploading")) {
    chipSeen = true; firstSeen = Date.now() - t0; break;
  }
  await page.waitForTimeout(1000);
}
console.log("RESULT:", JSON.stringify({ chipSeen, firstSeenMs: firstSeen, elapsedMs: Date.now() - t0 }));
console.log("NET:", JSON.stringify(net, null, 1));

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
