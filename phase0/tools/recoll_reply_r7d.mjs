// R7 补采 v3（recoll_reply_r7b.mjs 迭代）：丢弃陈旧虚拟化窗口，整页重载定位最新消息。
// v2 证据：滚动循环仅推进一个视窗（R4/R5→R5/R6），R7 区间始终未物化；重载后 ChatGPT 打开在最新消息处。
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { readReplySnapshot } from "./inbound_dom.mjs";
import {
  MIN_STABLE_READ_INTERVAL_MS,
  compareInboundSnapshots,
  persistInboundArtifacts,
} from "./inbound_reply.mjs";

const CDP_URL = "http://127.0.0.1:9222";
const CONV_UUID = "6b0bd3b4-6a10-83ee-a7ad-e69a02aecf15";
const SENT_USER_UNIT_KEY = "992f9233-d4f5-5ee6-8947-4895223521b5:0:user";
const FAILED_DIR = "D:/AIEO/phase0/logs/dispatch-2026-11-29T10-05-35";
const OUT_DIR = join(process.cwd(), "phase0", "logs", `recoll-${new Date().toISOString().replace(/[:.]/g, "-")}`);
const IDLE_WAIT_MS = Number(process.env.AIEO_RECOLL_IDLE_WAIT_MS || 30000);

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  writeFileSync(join(OUT_DIR, "run.log"), line + "\n", { flag: "a", encoding: "utf8" });
}

mkdirSync(OUT_DIR, { recursive: true });

const lock = acquireSessionLock({ holder: "gpt_dispatch_recoll_r7d" });
log("会话锁已获取（补采v4（真实DIL键））");
let browser;
try {
  if (!existsSync(FAILED_DIR)) throw new Error(`失败现场目录不存在: ${FAILED_DIR}`);
  copyFileSync(join(FAILED_DIR, "request.txt"), join(OUT_DIR, "request.txt"));

  browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error("CDP 无浏览器上下文");
  let page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) {
    page = await ctx.newPage();
  }
  await page.goto(`https://chatgpt.com/c/${CONV_UUID}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  log(`页面重载完成: ${page.url()}`);

  // 物化门：R7 标记出现 + 尾部为 assistant unit（重载后默认在最新处；必要时轻滚）
  const t0 = Date.now();
  let materialized = false;
  while (Date.now() - t0 < 90000) {
    materialized = await page.evaluate(() => {
      const txt = document.body.innerText;
      const units = [...document.querySelectorAll("[data-content-search-unit-key]")];
      const lastKey = units.length ? units[units.length - 1].getAttribute("data-content-search-unit-key") : "";
      return txt.includes("验收复核R7") && units.length >= 2 && lastKey.endsWith(":assistant");
    });
    if (materialized) break;
    await page.waitForTimeout(2000);
  }
  if (!materialized) {
    const units = await page.evaluate(() => [...document.querySelectorAll("[data-content-search-unit-key]")].map((u) => u.getAttribute("data-content-search-unit-key")));
    const tailText = await page.evaluate(() => document.body.innerText.slice(-600));
    throw new Error(`重载后R7区间仍未物化: units=${JSON.stringify(units.slice(-8))} tail=${JSON.stringify(tailText)}`);
  }
  log("R7 区间已物化（尾部 assistant + 含R7标记）");

  // 静置门
  const gate = await page.evaluate(() => {
    const composer = !!document.querySelector('[aria-label="询问 ChatGPT"], [aria-label="Ask ChatGPT"], #prompt-textarea');
    const units = document.querySelectorAll("[data-content-search-unit-key]").length;
    const stopCands = document.querySelectorAll(
      'button[aria-label="停止"], button[aria-label="Stop"], button[data-testid="stop-button"], form button[aria-label*="停止"], form button[aria-label*="Stop"]');
    let stopVisible = false;
    for (const el of stopCands) {
      if (el.offsetParent !== null || el.getClientRects().length > 0) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) { stopVisible = true; break; }
      }
    }
    return { composer, units, stopVisible, ok: composer && units > 0 && !stopVisible };
  });
  if (!gate.ok) throw new Error(`静置门未通过: ${JSON.stringify(gate)}`);
  log(`静置门通过（units=${gate.units}）；额外静置 ${IDLE_WAIT_MS}ms`);
  await page.waitForTimeout(IDLE_WAIT_MS);

  // 双读 + 稳定性比对（与 gpt_dispatch.mjs 相同契约）
  const firstStarted = Date.now();
  const first = await readReplySnapshot(page, SENT_USER_UNIT_KEY);
  await page.waitForTimeout(MIN_STABLE_READ_INTERVAL_MS);
  const secondStarted = Date.now();
  const second = await readReplySnapshot(page, SENT_USER_UNIT_KEY);
  const stability = compareInboundSnapshots(first, second, secondStarted - firstStarted);
  const stopAfter = await page.evaluate(() => {
    const stopCands = document.querySelectorAll(
      'button[aria-label="停止"], button[aria-label="Stop"], button[data-testid="stop-button"], form button[aria-label*="停止"], form button[aria-label*="Stop"]');
    for (const el of stopCands) {
      if (el.offsetParent !== null || el.getClientRects().length > 0) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return true;
      }
    }
    return false;
  });
  const checks = {
    final_stop_button_not_visible: stopAfter === false,
    tail_is_assistant: first.tail?.role === "assistant" && second.tail?.role === "assistant",
    dil_uuid_present: typeof second.tail?.assistantUuid === "string" && second.tail.assistantUuid.length > 0,
    uuid_stable: first.tail?.assistantUuid === second.tail?.assistantUuid,
    stable_unit_read: stability.stable === true,
    target_range_materialized: first.range_proof?.complete === true && second.range_proof?.complete === true,
  };
  log(`checks=${JSON.stringify(checks)}`);
  if (!Object.values(checks).every(Boolean)) {
    throw new Error(`完成判定未通过: ${JSON.stringify(checks)}`);
  }

  const extractedAt = new Date().toISOString();
  const artifacts = persistInboundArtifacts({ directory: OUT_DIR, snapshot: second, extractedAt });
  log(`reply 已落盘: ${artifacts.reply.path}（${Buffer.byteLength(second.reply, "utf8")} 字节，${second.unit_count} unit）`);

  const result = {
    recollection: true,
    reference_failed_dispatch_dir: "dispatch-2026-11-29T10-05-35",
    failure_code: "INBOUND_WINDOW_OVERLAP_CHANGED",
    remediation: "v4：整页重载+真实DIL键992f9233（fallback键解析把churn中的R6卷入重叠窗）；未重发任何消息",
    conversation_url: `https://chatgpt.com/c/${CONV_UUID}`,
    sent_user_unit_key: SENT_USER_UNIT_KEY,
    assistant_uuid: second.assistant_uuid,
    user_unit_key: second.user_unit_key,
    next_user_unit_key: second.next_user_unit_key,
    unit_keys: second.unit_keys,
    unit_count: second.unit_count,
    reply_bytes: Buffer.byteLength(second.reply, "utf8"),
    checks,
    stability,
    extracted_at: extractedAt,
    artifacts: { reply: artifacts.reply.path, raw_units: artifacts.rawUnits?.path ?? null },
  };
  writeFileSync(join(OUT_DIR, "result.json"), JSON.stringify(result, null, 2), "utf8");
  log("recoll COMPLETED");
  console.log(`RECOLL_DIR=${OUT_DIR}`);
} finally {
  try { if (browser) await browser.close(); } catch {}
  lock.release();
  log("会话锁已释放（补采v4（真实DIL键））");
}
