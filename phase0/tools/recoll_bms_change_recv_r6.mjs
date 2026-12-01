// BMS 变更收款 R6 补采驱动（仅提取，不发送、不重发）。
// 背景：R6 派单发送双验通过（fallback-turn-0:0:user，10:13:31），随后宿主取消工具执行，
// Chrome/CDP 被回收，采集未发生。按 L-018 禁重发→重启 CDP→归属校验型静态 DOM 补采。
// 三参数核对：
//   CONV_UUID=6b080302-21e4-83ec-bf70-3a4fa7199edf + SENT_USER_UNIT_KEY=fallback-turn-0:0:user +
//   FAILED_DIR=dispatch-2026-11-26T10-13-16；标记文本=[BMS-CHGREC-R6|退款上限口径；
//   前轮 R5 reply SHA 排除=7059dd59。
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { readDomUnits, readReplySnapshot } from "./inbound_dom.mjs";
import { MIN_STABLE_READ_INTERVAL_MS, compareInboundSnapshots, persistInboundArtifacts } from "./inbound_reply.mjs";

const CDP_URL = "http://127.0.0.1:9222";
const CONV_UUID = "6b080302-21e4-83ec-bf70-3a4fa7199edf";
const MARKER = "[BMS-CHGREC-R6|退款上限口径";
const PREV_REPLY_SHA = "7059dd59";
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FAILED_DIR = join(REPO_ROOT, "phase0", "logs", "dispatch-2026-11-26T10-13-16");
const OUT_DIR = join(REPO_ROOT, "phase0", "logs", "recoll-bms-change-recv-r6");

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  writeFileSync(join(OUT_DIR, "run.log"), line + "\n", { flag: "a", encoding: "utf8" });
}
mkdirSync(OUT_DIR, { recursive: true });
const lock = acquireSessionLock({ holder: "gpt_dispatch_recoll" });
log("会话锁已获取（补采 bms-change-recv-r6）");
let browser, cdp;
try {
  if (!existsSync(FAILED_DIR)) throw new Error(`失败现场目录不存在: ${FAILED_DIR}`);
  copyFileSync(join(FAILED_DIR, "request.txt"), join(OUT_DIR, "request.txt"));
  browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error("CDP 无浏览器上下文");
  let page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) {
    page = ctx.pages()[0] ?? await ctx.newPage();
    log(`目标会话页未常驻，只读导航至: https://chatgpt.com/c/${CONV_UUID}`);
    await page.goto(`https://chatgpt.com/c/${CONV_UUID}`, { waitUntil: "commit", timeout: 45000 });
    await page.waitForTimeout(8000);
  }
  if (!page.url().includes(CONV_UUID)) throw new Error(`目标会话页未找到: ${CONV_UUID}`);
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
  const userUnits = units.filter((u) => u.role === "user");
  const marked = userUnits.filter((u) => (u.text || "").includes(MARKER));
  if (marked.length !== 1) throw new Error(`本轮标记 user 定位失败: 命中 ${marked.length} 条（需恰 1 条）`);
  const target = marked[0];
  const lastUser = userUnits[userUnits.length - 1];
  if (target.key !== lastUser.key) throw new Error(`标记 user 非最后一个 user: target=${target.key} last=${lastUser.key}`);
  log(`本轮 user 定位成功: ${target.key}（简报标记唯一且为最后一个 user；发送双验报告键=fallback-turn-0:0:user 供对照）`);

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
    not_prev_reply_sha: !replySha.startsWith(PREV_REPLY_SHA),
    reply_nontrivial: Buffer.byteLength(second.reply, "utf8") > 500,
  };
  log(`checks=${JSON.stringify(checks)}`);
  if (!Object.values(checks).every(Boolean)) throw new Error(`完成判定未通过: ${JSON.stringify(checks)}`);
  const extractedAt = new Date().toISOString();
  const artifacts = persistInboundArtifacts({ directory: OUT_DIR, snapshot: second, extractedAt });
  await cdp.send("Page.clearDeviceMetricsOverride");
  log(`reply 已落盘: ${artifacts.reply.path}（${Buffer.byteLength(second.reply, "utf8")} 字节，SHA256=${replySha}）`);
  const result = {
    recollection: true, driver: "recoll_bms_change_recv_r6.mjs",
    remediation: "工具取消后禁重发；重启 CDP + 归属校验型定位（简报标记唯一+最后user断言+前轮R5 reply SHA排除），静态 DOM 补采",
    reference_failed_dispatch_dir: "phase0/logs/dispatch-2026-11-26T10-13-16",
    conversation_url: `https://chatgpt.com/c/${CONV_UUID}`,
    sent_user_unit_key_reported: "fallback-turn-0:0:user",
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
  log("会话锁已释放（补采 bms-change-recv-r6）");
}
