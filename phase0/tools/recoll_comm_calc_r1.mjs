// 依依提成方案咨询 R1 补采驱动：仅对已送达会话重新提取回复（不发送、不重发）。
// 背景：gpt_dispatch --new-session 发送双验 fail-closed（DEC-072 延迟送达），
//       只读诊断证实会话已建且 assistant 已回复（units=2）。按 L-018 禁重发→归属校验型补采。
// 三参数核对：CONV_UUID=6b040048-e494-83ec-8943-cef47a5857ed +
//   SENT_USER_UNIT_KEY=f2cf6b19-01bf-595f-9252-31995289723c:0:user（诊断实测值，发送双验报 missing）+
//   FAILED_DIR=dispatch-2026-11-23T08-57-37；标记文本=[COMM-CALC-R1|依依提成方案。
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { acquireSessionLock } from "../e2e-poc/session_lock.mjs";
import { readDomUnits, readReplySnapshot } from "./inbound_dom.mjs";
import {
  MIN_STABLE_READ_INTERVAL_MS, compareInboundSnapshots, persistInboundArtifacts,
} from "./inbound_reply.mjs";

const CDP_URL = "http://127.0.0.1:9222";
const CONV_UUID = "6b040048-e494-83ec-8943-cef47a5857ed";
const MARKER = "[COMM-CALC-R1|依依提成方案";
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FAILED_DIR = join(REPO_ROOT, "phase0", "logs", "dispatch-2026-11-23T08-57-37");
const OUT_DIR = join(REPO_ROOT, "phase0", "logs", "recoll-comm-calc-r1");

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  writeFileSync(join(OUT_DIR, "run.log"), line + "\n", { flag: "a", encoding: "utf8" });
}

mkdirSync(OUT_DIR, { recursive: true });
const lock = acquireSessionLock({ holder: "gpt_dispatch_recoll" });
log("会话锁已获取（补采 comm-calc-r1）");
let browser;
try {
  if (!existsSync(FAILED_DIR)) throw new Error(`失败现场目录不存在: ${FAILED_DIR}`);
  copyFileSync(join(FAILED_DIR, "request.txt"), join(OUT_DIR, "request.txt"));
  browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error("CDP 无浏览器上下文");
  let page = ctx.pages().find((p) => p.url().includes(CONV_UUID));
  if (!page) throw new Error(`目标会话页未找到: ${CONV_UUID}`);
  log(`页面就位: ${page.url()}`);
  const cdp = await ctx.newCDPSession(page);
  const vp = await page.evaluate(() => ({ w: innerWidth, dpr: devicePixelRatio }));
  await cdp.send("Page.setDeviceMetricsOverride", { width: vp.w, height: 20000, deviceScaleFactor: vp.dpr || 1, mobile: false });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(3000);

  const units = await readDomUnits(page);
  writeFileSync(join(OUT_DIR, "units-diag.json"), JSON.stringify(units.map((u) => ({
    key: u.key, role: u.role, visible: u.visible, text_head: (u.text || "").slice(0, 100),
  })), null, 2), "utf8");
  log(`物化 unit 共 ${units.length} 个`);
  const userUnits = units.filter((u) => u.role === "user");
  const marked = userUnits.filter((u) => (u.text || "").includes(MARKER));
  if (marked.length !== 1) throw new Error(`本轮标记 user 定位失败: 命中 ${marked.length} 条（需恰 1 条）`);
  const target = marked[0];
  const lastUser = userUnits[userUnits.length - 1];
  if (target.key !== lastUser.key) throw new Error(`标记 user 非最后一个 user: target=${target.key} last=${lastUser.key}`);
  log(`本轮 user 定位成功: ${target.key}（简报标记唯一且为最后一个 user）`);

  const first = await readReplySnapshot(page, target.key);
  await page.waitForTimeout(MIN_STABLE_READ_INTERVAL_MS);
  const second = await readReplySnapshot(page, target.key);
  const stability = compareInboundSnapshots(first, second, MIN_STABLE_READ_INTERVAL_MS);
  const stopAfter = await page.evaluate(() => Array.from(document.querySelectorAll("button")).some((b) =>
    (b.getAttribute("aria-label") || "").match(/停止|Stop/) && b.offsetParent !== null));
  const requestSha = createHash("sha256").update(units.find((u) => u.key === target.key).text, "utf8").digest("hex");
  const replySha = createHash("sha256").update(second.reply, "utf8").digest("hex");
  const checks = {
    final_stop_button_not_visible: stopAfter === false,
    tail_is_assistant: second.tail?.role === "assistant",
    dil_uuid_present: typeof second.tail?.assistantUuid === "string" && second.tail.assistantUuid.length > 0,
    uuid_stable: first.tail?.assistantUuid === second.tail?.assistantUuid,
    stable_unit_read: stability.stable === true,
    target_range_materialized: second.range_proof?.complete === true,
    not_brief_echo: replySha !== requestSha,
    reply_nontrivial: Buffer.byteLength(second.reply, "utf8") > 500,
  };
  log(`checks=${JSON.stringify(checks)}`);
  if (!Object.values(checks).every(Boolean)) throw new Error(`完成判定未通过: ${JSON.stringify(checks)}`);
  const extractedAt = new Date().toISOString();
  const artifacts = persistInboundArtifacts({ directory: OUT_DIR, snapshot: second, extractedAt });
  await cdp.send("Page.clearDeviceMetricsOverride");
  log(`reply 已落盘: ${artifacts.reply.path}（${Buffer.byteLength(second.reply, "utf8")} 字节，SHA256=${replySha}）`);
  const result = {
    recollection: true, driver: "recoll_comm_calc_r1.mjs",
    remediation: "归属校验型定位（简报标记唯一+最后user断言），DEC-072延迟送达补采，未重发任何消息",
    reference_failed_dispatch_dir: "phase0/logs/dispatch-2026-11-23T08-57-37",
    conversation_url: `https://chatgpt.com/c/${CONV_UUID}`,
    sent_user_unit_key_diagnosed: "f2cf6b19-01bf-595f-9252-31995289723c:0:user",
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
  if (browser) await browser.close().catch(() => {});
  lock.release();
  log("会话锁已释放（补采 comm-calc-r1）");
}
