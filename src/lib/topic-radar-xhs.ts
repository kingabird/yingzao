import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { promisify } from "node:util";
import { createJsonRepository } from "./json-repository";
import { record, radarId } from "./topic-radar-schema";
import { XHS_READ_SCRIPT } from "./topic-radar-xhs-dom";
import { parseXhsFailureDetails, xhsFailureDetail, type XhsDiagnostic, type XhsFailureDetail, type XhsFailureStep } from "./topic-radar-xhs-diagnostics";

export const XHS_QUERY_INTERVAL_SECONDS = 30;
// Sunday first; take at most three queries in day order, including extra theme words.
const XHS_WEEKLY_QUERIES = [["街头摄影"], ["插画", "东方美学"], ["建筑空间"], ["创意静物"], ["穿搭灵感"], ["人像摄影"], ["日常情绪"]] as const;
export function xhsQueriesForDate(timestamp: number): string[] {
  const day = new Date(timestamp + 8 * 60 * 60 * 1000).getUTCDay();
  if (!Number.isFinite(day)) throw new Error("采集计划时间无效");
  return Array.from({ length: 3 }, (_, offset) => XHS_WEEKLY_QUERIES[(day + offset) % 7]).flat().slice(0, 3);
}
export type XhsRow = { id: string; title: string; author: string; likes: string | null; publishedText: string | null; url: string; linkVerifiedAt?: string };
export type XhsSnapshot = { query: string; observedAt: string; searchUrl: string; rows: XhsRow[]; batchId?: string };
type Pause = "login-required" | "restricted" | "failed";
type PageResult = { status: "completed"; rows: XhsRow[]; searchUrl: string } | { status: Pause; message: string; failures?: XhsFailureDetail[] };
export type XhsState = {
  status: "idle" | "running" | "completed" | Pause;
  message: string;
  lastAttemptAt: string | null;
  lastScheduledDate: string | null;
  runId: string | null;
  snapshots: XhsSnapshot[];
  diagnostics?: XhsDiagnostic[];
};

function text(value: unknown, max = 500) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("小红书采集文本无效");
  return value.trim();
}
function time(value: unknown) {
  const result = text(value, 50);
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(result) || !Number.isFinite(Date.parse(result))) throw new Error("采集时间无效");
  return result;
}
function siteUrl(value: unknown) {
  const url = new URL(text(value, 4000));
  if (url.protocol !== "https:" || url.hostname !== "www.xiaohongshu.com" || url.port || url.username || url.password) throw new Error("小红书来源地址无效");
  return url;
}
export function parseXhsPage(value: unknown, query: string): PageResult {
  const input = record(value);
  if (input.status === "login-required" || input.status === "restricted" || input.status === "failed") return { status: input.status, message: text(input.message), ...(input.failures === undefined ? {} : { failures: parseXhsFailureDetails(input.failures) }) };
  if (input.status !== "completed") throw new Error("未识别的采集状态");
  const searchUrl = siteUrl(input.searchUrl);
  if (!/^\/search_result\/?$/.test(searchUrl.pathname) || searchUrl.searchParams.get("keyword") !== query) throw new Error("搜索页与本轮关键词不符");
  if (!Array.isArray(input.rows) || input.rows.length < 1 || input.rows.length > 5) throw new Error("每页仅允许 1–5 条搜索样本");
  const seen = new Set<string>();
  const rows = input.rows.map((value): XhsRow => {
    const row = record(value), id = text(row.id, 24), url = siteUrl(row.url);
    if (!/^[a-f0-9]{24}$/i.test(id) || !new RegExp(`^/(explore|search_result)/${id}/?$`, "i").test(url.pathname) || seen.has(id)) throw new Error("笔记编号重复或来源不匹配");
    seen.add(id);
    const likes = row.likes === null ? null : text(row.likes, 30);
    if (likes !== null && !/^\d[\d,.]*(?:万|千|亿|[kKwW])?\+?$/.test(likes)) throw new Error("点赞显示值无效");
    return { id, url: url.href, title: text(row.title), author: row.author === "" ? "作者未显示" : text(row.author, 100), likes, publishedText: row.publishedText === null ? null : text(row.publishedText, 100), ...(row.linkVerifiedAt === undefined ? {} : { linkVerifiedAt: time(row.linkVerifiedAt) }) };
  });
  return { status: "completed", searchUrl: searchUrl.href, rows };
}
function parseSnapshot(value: unknown): XhsSnapshot {
  const item = record(value), query = text(item.query, 80), page = parseXhsPage({ ...item, status: "completed" }, query);
  if (page.status !== "completed") throw new Error("采集快照无效");
  return { query, observedAt: time(item.observedAt), searchUrl: page.searchUrl, rows: page.rows, ...(item.batchId === undefined ? {} : { batchId: radarId(item.batchId) }) };
}
function parseDiagnostic(value: unknown): XhsDiagnostic {
  const item = record(value);
  return { runId: radarId(item.runId), query: text(item.query, 80), occurredAt: time(item.occurredAt), failures: parseXhsFailureDetails(item.failures) };
}
function repository(storagePath = process.env.YINGZAO_RADAR_XHS_PATH || join(process.cwd(), "data", "topic-radar-xhs.json")) {
  return createJsonRepository<XhsState>({
    storagePath, schemaVersion: 2,
    // Validation drops the obsolete nextEligibleAt field. Reads stay read-only;
    // an explicit migration or the next update persists this with a backup.
    migrations: { 1: (value) => ({ ...record(value), lastScheduledDate: null }) },
    defaultValue: () => ({ status: "idle", message: "尚未采集", lastAttemptAt: null, lastScheduledDate: null, runId: null, snapshots: [] }),
    validate(value) {
      const item = record(value);
      if (!["idle", "running", "completed", "login-required", "restricted", "failed"].includes(String(item.status)) || !Array.isArray(item.snapshots)) throw new Error("采集缓存无效");
      const lastAttemptAt = item.lastAttemptAt === null ? null : time(item.lastAttemptAt);
      const lastScheduledDate = item.lastScheduledDate === null ? null : text(item.lastScheduledDate, 10);
      if (lastScheduledDate && (!/^\d{4}-\d{2}-\d{2}$/.test(lastScheduledDate) || !Number.isFinite(Date.parse(`${lastScheduledDate}T00:00:00Z`)) || new Date(`${lastScheduledDate}T00:00:00Z`).toISOString().slice(0, 10) !== lastScheduledDate)) throw new Error("定时采集日期无效");
      const runId = item.runId === null ? null : text(item.runId, 100);
      if ((item.status === "running") !== Boolean(runId)) throw new Error("采集运行状态无效");
      if (item.diagnostics !== undefined && !Array.isArray(item.diagnostics)) throw new Error("采集诊断记录无效");
      return { status: item.status as XhsState["status"], message: text(item.message), lastAttemptAt, lastScheduledDate, runId, snapshots: item.snapshots.map(parseSnapshot), ...(item.diagnostics === undefined ? {} : { diagnostics: (item.diagnostics as unknown[]).map(parseDiagnostic) }) };
    },
  });
}
export async function readXhsState(storagePath?: string) { return repository(storagePath).read(); }

export async function migrateXhsSchedule(storagePath?: string) {
  return repository(storagePath).update((current) => {
    if (current.status === "running") throw new Error("采集进行中，暂不能迁移定时配置");
    return { value: current, result: current };
  });
}

// An explicitly requested repair appends corrected snapshots; original observations remain intact.
// Call only with URLs whose note detail was actually opened and matched to the original ID.
export async function repairXhsLinks(values: unknown, storagePath?: string) {
  if (!Array.isArray(values) || !values.length || values.length > 15) throw new Error("链接修复列表无效");
  const repairs = values.map((value) => {
    const item = record(value), id = text(item.id, 24), url = siteUrl(item.url), checkedAt = time(item.checkedAt);
    if (item.status !== "verified" || !/^[a-f0-9]{24}$/i.test(id) || !new RegExp(`^/(explore|search_result)/${id}/?$`, "i").test(url.pathname) || !url.searchParams.get("xsec_token")?.trim() || Date.parse(checkedAt) > Date.now()) throw new Error("修复链接必须已验证、带完整参数且匹配笔记编号");
    return { id, url: url.href, checkedAt };
  });
  if (new Set(repairs.map((item) => item.id)).size !== repairs.length) throw new Error("修复编号重复");
  return repository(storagePath).update((current) => {
    if (current.status === "running") throw new Error("采集进行中，不能同时修复链接");
    const latest = [...new Map(current.snapshots.map((snapshot) => [snapshot.query, snapshot])).values()];
    if (repairs.some((repair) => !latest.some((snapshot) => snapshot.rows.some((row) => row.id === repair.id)))) throw new Error("修复只能涉及已有样本");
    const corrected = latest.flatMap((snapshot) => {
      let changed = false;
      const rows = snapshot.rows.map((row) => {
        const repair = repairs.find((item) => item.id === row.id);
        if (!repair || (row.url === repair.url && row.linkVerifiedAt === repair.checkedAt)) return row;
        changed = true;
        return { ...row, url: repair.url, linkVerifiedAt: repair.checkedAt };
      });
      return changed ? [{ ...snapshot, rows }] : [];
    });
    const lastAccess = Math.max(Date.parse(current.lastAttemptAt || "1970-01-01"), ...repairs.map((item) => Date.parse(item.checkedAt)));
    const value: XhsState = { ...current, snapshots: [...current.snapshots, ...corrected], lastAttemptAt: new Date(lastAccess).toISOString() };
    return { value, result: value };
  });
}

// Explicit human review clears a pause without erasing the scheduled-run marker.
export async function resumeXhsAfterReview(storagePath?: string) {
  return repository(storagePath).update((current) => {
    if (current.status === "running" && Date.now() - Date.parse(current.lastAttemptAt || "") < 15 * 60_000) throw new Error("采集可能仍在运行，15 分钟内不能恢复；之后须先人工确认原进程已退出");
    const value: XhsState = { ...current, status: "idle", message: "已人工检查，可恢复采集", runId: null };
    return { value, result: value };
  });
}

// Bootstrap a previously observed page without navigating or issuing a site request.
export async function importXhsSnapshot(value: unknown, storagePath?: string) {
  const snapshot = parseSnapshot(value);
  if (Date.parse(snapshot.observedAt) > Date.now()) throw new Error("观察时间不能在未来");
  return repository(storagePath).update((current) => {
    if (current.lastAttemptAt || current.snapshots.length) throw new Error("初始快照已建立；禁止用导入覆盖采集状态");
    const next: XhsState = { status: "completed", message: "已验证登录并读取当前搜索页", runId: null, lastAttemptAt: snapshot.observedAt, lastScheduledDate: null, snapshots: [snapshot] };
    return { value: next, result: next };
  });
}

const execute = promisify(execFile);
type Command = (args: string[]) => Promise<string>;
const command: Command = async (args) => {
  const signal = AbortSignal.timeout(30_000);
  try { return (await execute("opencli", args, { encoding: "utf8", signal, maxBuffer: 4 * 1024 * 1024 })).stdout; }
  catch (error) {
    // A signal from our own deadline distinguishes timeout from other kills.
    if (error instanceof Error) Object.assign(error, { timedOut: signal.aborted });
    throw error;
  }
};

export function classifyXhsError(error: unknown): { status: Pause; message: string } {
  const item = error as { stderr?: string; message?: string } | null;
  const details = `${item?.stderr || ""} ${item?.message || ""}`;
  // Do not persist stderr: it can include page URLs or unrelated browser data.
  if (/AUTH_REQUIRED|LOGIN_REQUIRED/i.test(details)) return { status: "login-required", message: "登录失效，需人工登录后恢复" };
  if (/RATE_LIMIT|CAPTCHA|FORBIDDEN|\b403\b|\b429\b/i.test(details)) return { status: "restricted", message: "检测到验证或访问限制，已暂停；请人工检查服务提示后再恢复" };
  return { status: "failed", message: "OpenCLI 读取失败，已暂停；请检查浏览器连接或页面结构，不自动重试" };
}

export async function readXhsWithOpenCli(query: string, run: Command = command): Promise<PageResult> {
  const session = `yingzao-radar-${randomUUID().slice(0, 8)}`;
  const url = new URL("https://www.xiaohongshu.com/search_result/");
  url.searchParams.set("keyword", query); url.searchParams.set("source", "web_search_result_notes"); url.searchParams.set("type", "51");
  let result: PageResult;
  let step: XhsFailureStep = "open";
  try {
    await run(["browser", session, "open", url.href, "--window", "background"]);
    // Inspect the owned page before read-only DOM extraction. Never scroll or paginate.
    step = "state";
    await run(["browser", session, "state"]);
    step = "eval";
    const output = await run(["browser", session, "eval", XHS_READ_SCRIPT]);
    step = "parse-json";
    const value = JSON.parse(output);
    step = "validate-page";
    result = parseXhsPage(value, query);
    if (result.status !== "completed") result = { ...result, failures: [pageFailure(result)] };
  } catch (error) {
    result = { ...classifyXhsError(error), failures: [xhsFailureDetail(step, error, step === "parse-json" ? "INVALID_JSON" : step === "validate-page" ? "INVALID_PAGE" : "UNKNOWN")] };
  }
  try { await run(["browser", session, "close"]); }
  catch (error) {
    const failure = xhsFailureDetail("close", error);
    // Preserve a preceding access restriction and its cause if cleanup also fails.
    if (result.status !== "completed") return { ...result, failures: [...(result.failures ?? []), failure] };
    return { status: "failed", message: "浏览器会话未能释放，已暂停；请检查残留采集标签页", failures: [failure] };
  }
  return result;
}

function pageFailure(result: { status: Pause; message: string }) {
  return xhsFailureDetail("validate-page", undefined, result.status === "login-required" ? "LOGIN_REQUIRED" : result.status === "restricted" ? "FORBIDDEN" : result.message === "页面未出现可读取结果；本轮未滚动或重试" ? "PAGE_TIMEOUT" : "PAGE_FAILED");
}

type CollectOptions = { storagePath?: string; now?: () => number; readPage?: (query: string) => Promise<PageResult>; wait?: (ms: number) => Promise<void>; intervalSeconds?: number; scheduled?: boolean };
export async function collectXhs(options: CollectOptions = {}) {
  const intervalSeconds = options.intervalSeconds ?? XHS_QUERY_INTERVAL_SECONDS;
  if (!Number.isInteger(intervalSeconds) || intervalSeconds < 30 || intervalSeconds > 300) throw new Error("关键词读取间隔必须为 30–300 秒的整数");
  const repo = repository(options.storagePath), now = options.now || Date.now;
  const reservation = await repo.update<{ runId: string | null; reason: string; queries?: string[] }>((current) => {
    if (!["idle", "completed"].includes(current.status)) return { value: current, result: { runId: null, reason: "paused" } };
    const started = now(), date = new Date(started + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (options.scheduled && current.lastScheduledDate === date) return { value: current, result: { runId: null, reason: "already-run-today" } };
    const runId = randomUUID();
    return { value: { ...current, status: "running", message: "正在依次读取少量搜索样本", runId, lastAttemptAt: new Date(started).toISOString(), lastScheduledDate: options.scheduled ? date : current.lastScheduledDate }, result: { runId, reason: "started", queries: xhsQueriesForDate(started) } };
  });
  if (!reservation.runId) return { outcome: reservation.reason, state: await repo.read() };
  const wait = options.wait || ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const queries = reservation.queries!;
  for (const [index, query] of queries.entries()) {
    let result: PageResult;
    let step: XhsFailureStep = "wait";
    try {
      if (index) await wait(intervalSeconds * 1000);
      step = "read-page";
      const page = await (options.readPage || readXhsWithOpenCli)(query);
      step = "validate-page";
      result = parseXhsPage(page, query);
    } catch (error) { result = { ...classifyXhsError(error), failures: [xhsFailureDetail(step, error, step === "validate-page" ? "INVALID_PAGE" : "UNKNOWN")] }; }
    const observedAt = new Date(now()).toISOString();
    await repo.update((current) => {
      if (current.runId !== reservation.runId) throw new Error("采集任务状态发生变化；停止后续访问");
      const finished = result.status !== "completed" || index === queries.length - 1;
      const value: XhsState = { ...current,
        status: result.status === "completed" ? (finished ? "completed" : "running") : result.status,
        message: result.status === "completed" ? "已读取搜索样本；不代表全站热榜或热度增长" : result.message,
        runId: finished ? null : current.runId,
        snapshots: result.status === "completed" ? [...current.snapshots, { query, observedAt, searchUrl: result.searchUrl, rows: result.rows, batchId: reservation.runId! }] : current.snapshots,
        ...(result.status === "completed" ? {} : { diagnostics: [...(current.diagnostics ?? []), { runId: reservation.runId!, query, occurredAt: observedAt, failures: result.failures ?? [pageFailure(result)] }] }),
      };
      return { value, result: undefined };
    });
    if (result.status !== "completed") break;
  }
  return { outcome: "attempted", state: await repo.read() };
}
