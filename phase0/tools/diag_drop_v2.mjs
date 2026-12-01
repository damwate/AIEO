// 诊断 v2：drop 直打 contenteditable + 全量网络/console 捕获 + 聚焦 setInputFiles 对照
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const FILE = "D:\\javacode\\yotin\\document\\01_业务功能\\04_变更与结算专题\\销售提成-9月-签字版新.xlsx";
const FNAME = "销售提成-9月-签字版新.xlsx";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const pages = browser.contexts()[0]?.pages() ?? [];
const page = pages.find(p => p.url().includes("chatgpt.com"));
if (!page) { console.log("NO_CHATGPT_PAGE"); process.exit(0); }

const net = [];
page.on("request", r => {
  if (/files|upload|storage|oai|atlas/i.test(r.url())) {
    net.push({ phase: "req", method: r.method(), url: r.url().slice(0, 130) });
  }
});
page.on("response", async r => {
  if (/files|upload|storage|oai|atlas/i.test(r.url())) {
    let body = "";
    try { body = (await r.text()).slice(0, 220); } catch {}
    net.push({ phase: "res", status: r.status(), method: r.request().method(), url: r.url().slice(0, 130), body });
  }
});
page.on("console", m => { if (m.type() === "error") net.push({ phase: "console", text: m.text().slice(0, 200) }); });

const comp = page.locator('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea').filter({ visible: true }).first();
await comp.waitFor({ state: "visible", timeout: 10000 });
console.log("COMPOSER_EMPTY:", ((await comp.innerText()) || "").trim() === "");

const b64 = readFileSync(FILE).toString("base64");
const dropResult = await page.evaluate(async (payload) => {
  const bytes = Uint8Array.from(atob(payload.b64), c => c.charCodeAt(0));
  const file = new File([bytes], payload.name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const dt = new DataTransfer();
  dt.items.add(file);
  const target = document.querySelector('#prompt-textarea, [aria-label="询问 ChatGPT"]');
  if (!target) return { dropped: false, reason: "no target" };
  const opts = { bubbles: true, cancelable: true, dataTransfer: dt, composed: true };
  for (const type of ["dragenter", "dragover", "drop"]) {
    target.dispatchEvent(new DragEvent(type, opts));
  }
  return { dropped: true };
}, { b64, name: FNAME });
console.log("DROP_RESULT:", JSON.stringify(dropResult));

const t0 = Date.now();
let chipSeen = false, firstSeen = -1;
while (Date.now() - t0 < 60000) {
  const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
  if (bodyText.includes(FNAME) || bodyText.includes("正在上传") || bodyText.includes("Uploading")) {
    chipSeen = true; firstSeen = Date.now() - t0; break;
  }
  await page.waitForTimeout(1000);
}
console.log("PHASE1_DROP:", JSON.stringify({ chipSeen, firstSeenMs: firstSeen, elapsedMs: Date.now() - t0 }));

if (!chipSeen) {
  console.log("PHASE2: 聚焦 composer 后重试 setInputFiles");
  await comp.click();
  await page.waitForTimeout(800);
  await page.locator('input[aria-label="附加文件"]').first().setInputFiles(FILE);
  const t1 = Date.now();
  while (Date.now() - t1 < 30000) {
    const bodyText = (await page.evaluate(() => document.body.innerText).catch(() => "")) || "";
    if (bodyText.includes(FNAME)) { chipSeen = true; firstSeen = Date.now() - t1; break; }
    await page.waitForTimeout(1000);
  }
  console.log("PHASE2_SETINPUTFILES:", JSON.stringify({ chipSeen, firstSeenMs: firstSeen }));
}

console.log("NET_CAPTURE:", JSON.stringify(net, null, 1));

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
