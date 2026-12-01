// 小店售后查询 R1 静态补采；仅提取，不发送、不重发。
// 三参数：CONV_UUID + SENT_USER_UNIT_KEY + FAILED_DIR；归属=marker唯一+最后user；新会话无前轮reply。
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { readDomUnits, readReplySnapshot } from "./inbound_dom.mjs";
import { MIN_STABLE_READ_INTERVAL_MS, compareInboundSnapshots, persistInboundArtifacts } from "./inbound_reply.mjs";

const CDP_URL = "http://127.0.0.1:9222";
const CONV_UUID = "6b069fcc-e330-83ec-adfd-98416b76667a";
const SENT_USER_UNIT_KEY = "fallback-turn-0:0:user";
const MARKER = "[小店售后查询R1|yiyi-2026-09-10";
const PREV_REPLY_SHA = null;
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FAILED_DIR = join(REPO_ROOT, "phase0", "logs", "dispatch-2026-11-25T08-43-04");
const OUT_DIR = join(REPO_ROOT, "phase0", "logs", "recoll-shop-aftersale-r1");

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  writeFileSync(join(OUT_DIR, "run.log"), line + "\n", { flag: "a", encoding: "utf8" });
}
mkdirSync(OUT_DIR, { recursive: true });
const lock = acquireSessionLock({ holder: "gpt_dispatch_recoll" });
log("会话锁已获取（补采 shop-aftersale-r1）");
let browser, cdp;
try {
  if (!existsSync(FAILED_DIR)) throw new Error(`失败现场目录不存在: ${FAILED_DIR}`);
  copyFileSync(join(FAILED_DIR, "request.txt"), join(OUT_DIR, "request.txt"));
  browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error("CDP 无浏览器上下文");
  const page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error(`目标会话页未找到: ${CONV_UUID}`);
  log(`页面就位: ${page.url()}`);
  cdp = await ctx.newCDPSession(page);
  const vp = await page.evaluate(() => ({ w: innerWidth, dpr: devicePixelRatio }));
  await cdp.send("Page.setDeviceMetricsOverride", { width: vp.w, height: 20000, deviceScaleFactor: vp.dpr || 1, mobile: false });
  await page.waitForTimeout(5000);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(4000);

  const units = await readDomUnits(page);
  writeFileSync(join(OUT_DIR, "units-diag.json"), JSON.stringify(units.map((u) => ({
    key: u.key, role: u.role, visible: u.visible, text_head: (u.text || "").slice(0, 120),
  })), null, 2), "utf8");
  log(`物化 unit 共 ${units.length} 个`);
  const userUnits = units.filter((u) => u.role === "user");
  const marked = userUnits.filter((u) => (u.text || "").includes(MARKER));
  if (marked.length !== 1) throw new Error(`本轮标记 user 定位失败: ${marked.length}`);
  const target = marked[0];
  const lastUser = userUnits[userUnits.length - 1];
  if (target.key !== lastUser.key) throw new Error(`标记 user 非最后一个 user: ${target.key} / ${lastUser.key}`);
  log(`本轮 user 定位成功: ${target.key}；发送报告键=${SENT_USER_UNIT_KEY}`);

  const first = await readReplySnapshot(page, target.key);
  await page.waitForTimeout(MIN_STABLE_READ_INTERVAL_MS);
  const second = await readReplySnapshot(page, target.key);
  const stability = compareInboundSnapshots(first, second, MIN_STABLE_READ_INTERVAL_MS);
  const stopAfter = await page.evaluate(() => Array.from(document.querySelectorAll("button")).some((b) =>
    (b.getAttribute("aria-label") || "").match(/停止|Stop/) && b.offsetParent !== null));
  const replySha = createHash("sha256").update(second.reply, "utf8").digest("hex");
  const checks = {
    final_stop_button_not_visible: stopAfter === false,
    tail_is_assistant: second.tail?.role === "assistant",
    dil_uuid_present: typeof second.tail?.assistantUuid === "string" && second.tail.assistantUuid.length > 0,
    uuid_stable: first.tail?.assistantUuid === second.tail?.assistantUuid,
    stable_unit_read: stability.stable === true,
    target_range_materialized: second.range_proof?.complete === true,
    not_prev_reply_sha: PREV_REPLY_SHA === null || !replySha.startsWith(PREV_REPLY_SHA),
    reply_nontrivial: Buffer.byteLength(second.reply, "utf8") > 500,
  };
  log(`checks=${JSON.stringify(checks)}`);
  if (!Object.values(checks).every(Boolean)) throw new Error(`完成判定未通过: ${JSON.stringify(checks)}`);
  const extractedAt = new Date().toISOString();
  const artifacts = persistInboundArtifacts({ directory: OUT_DIR, snapshot: second, extractedAt });
  await cdp.send("Page.clearDeviceMetricsOverride");
  log(`reply 已落盘: ${artifacts.reply.path}（${Buffer.byteLength(second.reply, "utf8")} 字节，SHA256=${replySha}）`);
  const result = {
    recollection: true, driver: "recoll_shop_aftersale_r1.mjs",
    remediation: "静态DOM补采+marker唯一+最后user；新会话无前轮reply；未重发",
    reference_failed_dispatch_dir: "phase0/logs/dispatch-2026-11-25T08-43-04",
    conversation_url: `https://chatgpt.com/c/${CONV_UUID}`,
    sent_user_unit_key_reported: SENT_USER_UNIT_KEY,
    located_user_unit_key: target.key, assistant_uuid: second.assistant_uuid,
    unit_keys: second.unit_keys, unit_count: second.unit_count,
    reply_bytes: Buffer.byteLength(second.reply, "utf8"), reply_sha256: replySha,
    checks, stability, extracted_at: extractedAt,
    artifacts: { reply: artifacts.reply.path, raw_units: artifacts.rawUnits?.path ?? null },
  };
  writeFileSync(join(OUT_DIR, "result.json"), JSON.stringify(result, null, 2), "utf8");
  log("recoll COMPLETED");
  console.log(`RECOLL_DIR=${OUT_DIR}`);
} catch (e) {
  log(`recoll FAILED: ${e && e.message}`);
  console.error("RECOLL_FAILED:", e && e.message);
  process.exitCode = 1;
} finally {
  if (cdp) await cdp.send("Page.clearDeviceMetricsOverride").catch(() => {});
  if (browser) await browser.close().catch(() => {});
  lock.release();
  log("会话锁已释放（补采 shop-aftersale-r1）");
}
