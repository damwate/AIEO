// 诊断 v3：CDP Input.dispatchDragEvent 原生拖拽管线（文件走磁盘真实路径），45s 观察
import { chromium } from "playwright";

const FILE_PATH = "D:\\javacode\\yotin\\document\\01_业务功能\\04_变更与结算专题\\销售提成-9月-签字版新.xlsx";
const FNAME = "销售提成-9月-签字版新.xlsx";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const net = [];
page.on("response", r => {
  if (/files|upload|oaiusercontent/i.test(r.url())) {
    net.push({ status: r.status(), method: r.request().method(), url: r.url().slice(0, 120) });
  }
});

const cdp = await page.context().newCDPSession(page);

const comp = page.locator('#prompt-textarea, [aria-label="询问 ChatGPT"]').filter({ visible: true }).first();
await comp.waitFor({ state: "visible", timeout: 10000 });
const box = await comp.boundingBox();
if (!box) { console.log("NO_BOX"); process.exit(0); }
const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 40);
console.log("TARGET", JSON.stringify({ x: Math.round(x), y: Math.round(y) }));

const dragData = {
  items: [],
  files: [FILE_PATH],
  dragOperationsMask: 1, // copy
};

for (const type of ["dragEnter", "dragOver"]) {
  await cdp.send("Input.dispatchDragEvent", { type, x, y, data: dragData }).catch(e => console.log(type, "ERR:", e.message));
  await page.waitForTimeout(300);
}
console.log("DISPATCHED enter+over");

await cdp.send("Input.dispatchDragEvent", { type: "drop", x, y, data: dragData }).catch(e => console.log("drop ERR:", e.message));
console.log("DISPATCHED drop");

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
