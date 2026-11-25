import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { collectXhs, importXhsSnapshot, migrateXhsSchedule, parseXhsPage, readXhsState, readXhsWithOpenCli, repairXhsLinks, resumeXhsAfterReview, xhsQueriesForDate } from "./topic-radar-xhs";
import { parseXhsFailureDetails, xhsFailureDetail } from "./topic-radar-xhs-diagnostics";

const start = Date.parse("2026-09-16T00:00:00Z");
function page(query = "AI写真") {
  return { status: "completed" as const, searchUrl: `https://www.xiaohongshu.com/search_result/?keyword=${encodeURIComponent(query)}`, rows: [{ id: "6a83e8c3000000002402fa0d", title: "黑白穿搭", author: "作者", likes: null, publishedText: "08-18", url: "https://www.xiaohongshu.com/explore/6a83e8c3000000002402fa0d" }] };
}
async function storage(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "radar-xhs-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, "state.json");
}

test("search snapshots preserve unknown likes and raw partial dates, reject stale or unsafe results", () => {
  const parsed = parseXhsPage(page(), "AI写真");
  assert.equal(parsed.status, "completed");
  if (parsed.status !== "completed") return;
  assert.equal(parsed.rows[0].likes, null);
  assert.equal(parsed.rows[0].publishedText, "08-18");
  assert.throws(() => parseXhsPage(page(), "AI穿搭"), /关键词/);
  assert.throws(() => parseXhsPage({ ...page(), rows: [...page().rows, ...page().rows] }, "AI写真"), /重复/);
  for (const url of ["https://evil.test/explore/6a83e8c3000000002402fa0d", "javascript:alert(1)", "https://www.xiaohongshu.com/explore/000000000000000000000000"]) {
    assert.throws(() => parseXhsPage({ ...page(), rows: [{ ...page().rows[0], url }] }, "AI写真"));
  }
});

test("initial import is offline and preserves history without delaying collection", async (t) => {
  const storagePath = await storage(t);
  const snapshot = { ...page(), query: "AI写真", observedAt: new Date(start).toISOString() };
  await importXhsSnapshot(snapshot, storagePath);
  await assert.rejects(() => importXhsSnapshot(snapshot, storagePath), /禁止/);
  assert.equal((await readXhsState(storagePath)).snapshots.length, 1);
  const result = await collectXhs({ storagePath, now: () => start + 1000, readPage: async (query) => page(query), wait: async () => {} });
  assert.equal(result.outcome, "attempted");
  assert.equal(result.state.snapshots.length, 4);
  assert.equal(result.state.lastScheduledDate, null);
  assert.deepEqual(result.state.snapshots[0].rows, snapshot.rows);
});

test("verified link repair preserves original observations and history without adding a cooldown", async (t) => {
  const storagePath = await storage(t);
  await importXhsSnapshot({ ...page(), query: "AI写真", observedAt: new Date(start).toISOString() }, storagePath);
  const repair = { id: page().rows[0].id, status: "verified", url: `${page().rows[0].url}?xsec_token=example%2B&xsec_source=pc_search`, checkedAt: new Date(start + 60_000).toISOString() };
  const result = await repairXhsLinks([repair], storagePath);
  assert.equal(result.snapshots.length, 2);
  assert.equal(result.snapshots[0].rows[0].url, page().rows[0].url);
  assert.equal(result.snapshots[1].rows[0].url, repair.url);
  assert.equal(result.snapshots[1].rows[0].linkVerifiedAt, repair.checkedAt);
  assert.equal(result.snapshots[1].observedAt, result.snapshots[0].observedAt);
  assert.equal(result.lastAttemptAt, repair.checkedAt);
  assert.equal(result.lastScheduledDate, null);
  assert.equal("nextEligibleAt" in result, false);
  assert.equal((await repairXhsLinks([repair], storagePath)).snapshots.length, 2);
  await assert.rejects(() => repairXhsLinks([{ ...repair, url: page().rows[0].url }], storagePath), /完整参数/);
  await assert.rejects(() => repairXhsLinks([{ ...repair, id: "000000000000000000000000" }], storagePath), /编号/);
  await assert.rejects(() => repairXhsLinks([{ ...repair, status: "found" }], storagePath), /已验证/);
  assert.equal((await readXhsState(storagePath)).snapshots.length, 2);
});

test("scheduled collectors run once per Shanghai date with no rolling interval and serialize keyword reads", async (t) => {
  const storagePath = await storage(t), calls: string[] = [], waits: number[] = [];
  const options = { storagePath, scheduled: true, now: () => start, readPage: async (query: string) => { calls.push(query); return page(query); }, wait: async (ms: number) => { waits.push(ms); } };
  const results = await Promise.all([collectXhs(options), collectXhs(options)]);
  assert.equal(results.filter((result) => result.outcome === "attempted").length, 1);
  assert.deepEqual(calls, ["创意静物", "穿搭灵感", "人像摄影"]);
  assert.deepEqual(waits, [30000, 30000]);
  await migrateXhsSchedule(storagePath);
  assert.equal((await collectXhs({ ...options, now: () => start + 16 * 60 * 60 * 1000 - 1 })).outcome, "already-run-today");
  assert.equal(calls.length, 3);
  assert.equal((await collectXhs({ ...options, now: () => start + 16 * 60 * 60 * 1000 })).outcome, "attempted");
  assert.equal((await readXhsState(storagePath)).snapshots.length, 6);
  assert.equal((await readXhsState(storagePath)).lastScheduledDate, "2026-09-17");
  assert.deepEqual(calls.slice(3), ["穿搭灵感", "人像摄影", "日常情绪"]);
});

test("legacy schedule migration removes the timer, backs up history and preserves access pauses", async (t) => {
  const storagePath = await storage(t);
  const snapshot = { ...page(), query: "AI写真", observedAt: new Date(start).toISOString() };
  const legacy = { schemaVersion: 1, revision: 4, status: "restricted", message: "需人工检查", lastAttemptAt: snapshot.observedAt, nextEligibleAt: new Date(start + 72 * 60 * 60 * 1000).toISOString(), runId: null, snapshots: [snapshot] };
  const raw = JSON.stringify(legacy);
  await writeFile(storagePath, raw);
  assert.equal((await readXhsState(storagePath)).lastScheduledDate, null);
  assert.equal(await readFile(storagePath, "utf8"), raw);
  const migrated = await migrateXhsSchedule(storagePath);
  assert.equal(migrated.status, "restricted");
  assert.equal(migrated.snapshots.length, 1);
  const persisted = JSON.parse(await readFile(storagePath, "utf8"));
  assert.equal(persisted.schemaVersion, 2);
  assert.equal("nextEligibleAt" in persisted, false);
  const backups = await readdir(`${storagePath}.backups`);
  assert.equal(backups.length, 1);
  assert.equal(await readFile(join(`${storagePath}.backups`, backups[0]), "utf8"), raw);
  assert.equal((await collectXhs({ storagePath, scheduled: true, now: () => start, readPage: async () => { throw new Error("must not access site"); } })).outcome, "paused");
  await resumeXhsAfterReview(storagePath);
  assert.equal((await collectXhs({ storagePath, scheduled: true, now: () => start + 1000, wait: async () => {}, readPage: async (query) => page(query) })).outcome, "attempted");
});

test("weekly queries follow Shanghai midnight and wrap into the next week", () => {
  assert.deepEqual(xhsQueriesForDate(Date.parse("2026-09-20T15:59:59Z")), ["街头摄影", "插画", "东方美学"]);
  assert.deepEqual(xhsQueriesForDate(Date.parse("2026-09-20T16:00:00Z")), ["插画", "东方美学", "建筑空间"]);
  assert.deepEqual(xhsQueriesForDate(Date.parse("2026-09-22T01:00:00Z")), ["建筑空间", "创意静物", "穿搭灵感"]);
  assert.throws(() => xhsQueriesForDate(NaN), /时间无效/);
});

test("query interval is configurable and invalid values cannot start a collection", async (t) => {
  const storagePath = await storage(t), waits: number[] = [];
  for (const intervalSeconds of [0, 29, 301, 30.5, NaN]) {
    await assert.rejects(() => collectXhs({ storagePath, intervalSeconds, readPage: async () => { throw new Error("must not access site"); } }), /读取间隔/);
  }
  assert.equal((await readXhsState(storagePath)).lastAttemptAt, null);
  await collectXhs({ storagePath, now: () => start, intervalSeconds: 45, wait: async (ms) => { waits.push(ms); }, readPage: async (query) => page(query) });
  assert.deepEqual(waits, [45000, 45000]);
});

test("restriction stops remaining queries and daily scheduling cannot resume it automatically", async (t) => {
  const storagePath = await storage(t);
  let calls = 0;
  const options = { storagePath, scheduled: true, now: () => start, wait: async () => {}, readPage: async (query: string) => ++calls === 1 ? page(query) : { status: "restricted" as const, message: "访问受限" } };
  const result = await collectXhs(options);
  assert.equal(calls, 2);
  assert.equal(result.state.status, "restricted");
  assert.equal(result.state.snapshots.length, 1);
  assert.equal((await collectXhs({ ...options, now: () => start + 24 * 60 * 60 * 1000 })).outcome, "paused");
  await resumeXhsAfterReview(storagePath);
  assert.equal((await collectXhs(options)).outcome, "already-run-today");
  assert.equal(calls, 2);
});

test("timeout pauses on the first page and does not retry on subsequent runs", async (t) => {
  const storagePath = await storage(t);
  let calls = 0;
  const options = { storagePath, now: () => start, readPage: async () => { calls++; throw new Error("timeout"); } };
  assert.equal((await collectXhs(options)).state.status, "failed");
  assert.equal((await collectXhs(options)).outcome, "paused");
  assert.equal(calls, 1);
});

test("OpenCLI uses an owned tab, no pagination, and releases it even on 429", async () => {
  const commands: string[][] = [];
  const result = await readXhsWithOpenCli("AI写真", async (args) => {
    commands.push(args);
    return args[2] === "eval" ? JSON.stringify(page()) : "{}";
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(commands.map((args) => args[2]), ["open", "state", "eval", "close"]);
  assert.equal(new Set(commands.map((args) => args[1])).size, 1);
  const failed: string[][] = [];
  const restricted = await readXhsWithOpenCli("AI写真", async (args) => {
    failed.push(args);
    if (args[2] === "open") throw Object.assign(new Error("failed"), { stderr: "RATE_LIMIT 429" });
    return "{}";
  });
  assert.equal(restricted.status, "restricted");
  assert.deepEqual(failed.map((args) => args[2]), ["open", "close"]);
});

test("diagnostics identify each OpenCLI step without retaining command output or secrets", async () => {
  const secret = "https://private.example/?xsec_token=SECRET_COOKIE";
  for (const step of ["open", "state", "eval", "close"] as const) {
    const commands: string[] = [];
    const result = await readXhsWithOpenCli("插画", async (args) => {
      commands.push(args[2]);
      if (args[2] === step) throw Object.assign(new Error(`command ${secret}`), { code: 1, stderr: `ECONNREFUSED ${secret}`, stdout: secret, signal: "SIGTERM" });
      return args[2] === "eval" ? JSON.stringify(page("插画")) : "{}";
    });
    assert.equal(result.status, "failed");
    assert.deepEqual(result.failures, [{ step, code: "ECONNREFUSED", timedOut: false, exitCode: 1, signal: "SIGTERM" }]);
    assert.equal(commands.filter((command) => command === step).length, 1);
    assert.equal(commands.at(-1), "close");
    assert.doesNotMatch(JSON.stringify(result), /SECRET_COOKIE|private\.example|stderr|stdout|stack/);
  }
});

test("JSON decoding, schema validation and empty-page deadlines have distinct diagnostics", async () => {
  const cases = [
    { output: "not-json SECRET_COOKIE", step: "parse-json", code: "INVALID_JSON", timedOut: false },
    { output: JSON.stringify(page("wrong keyword")), step: "validate-page", code: "INVALID_PAGE", timedOut: false },
    { output: JSON.stringify({ status: "failed", message: "页面未出现可读取结果；本轮未滚动或重试" }), step: "validate-page", code: "PAGE_TIMEOUT", timedOut: true },
  ];
  for (const item of cases) {
    const result = await readXhsWithOpenCli("插画", async (args) => args[2] === "eval" ? item.output : "{}");
    if (result.status === "completed") throw new Error("expected failure");
    assert.deepEqual(result.failures, [{ step: item.step, code: item.code, timedOut: item.timedOut, exitCode: null, signal: null }]);
    assert.doesNotMatch(JSON.stringify(result), /SECRET_COOKIE/);
  }
});

test("an owned command deadline is distinguished from an unrelated process kill", async () => {
  for (const timedOut of [true, false]) {
    const result = await readXhsWithOpenCli("插画", async (args) => {
      if (args[2] === "state") throw Object.assign(new Error("aborted"), { code: "ABORT_ERR", timedOut, killed: true, signal: "SIGTERM" });
      return "{}";
    });
    if (result.status === "completed") throw new Error("expected failure");
    assert.equal(result.failures?.[0].timedOut, timedOut);
    assert.equal(result.failures?.[0].code, timedOut ? "COMMAND_TIMEOUT" : "ABORT_ERR");
  }
});

test("cleanup failure retains the original restriction and both safe diagnostic details", async () => {
  const result = await readXhsWithOpenCli("插画", async (args) => {
    if (args[2] === "open") throw Object.assign(new Error("blocked"), { stderr: "RATE_LIMIT 429 secret", code: 1 });
    throw Object.assign(new Error("connection lost secret"), { code: "ECONNRESET" });
  });
  assert.equal(result.status, "restricted");
  assert.deepEqual(result.failures?.map(({ step, code }) => ({ step, code })), [{ step: "open", code: "RATE_LIMIT" }, { step: "close", code: "ECONNRESET" }]);
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});

test("safe diagnostics persist the failing keyword and survive pauses, resume and later success", async (t) => {
  const storagePath = await storage(t);
  const sunday = Date.parse("2026-09-20T01:00:00Z");
  let calls = 0;
  const result = await collectXhs({ storagePath, scheduled: true, now: () => sunday, wait: async () => {}, readPage: async (query) => {
    calls++;
    if (calls === 1) return page(query);
    return readXhsWithOpenCli(query, async (args) => {
      if (args[2] === "eval") throw Object.assign(new Error("SECRET_COOKIE"), { timedOut: true, code: "ABORT_ERR" });
      return "{}";
    });
  } });
  assert.equal(calls, 2);
  assert.equal(result.state.snapshots.length, 1);
  const diagnostic = result.state.diagnostics?.[0];
  assert.equal(diagnostic?.query, "插画");
  assert.equal(diagnostic?.occurredAt, new Date(sunday).toISOString());
  assert.equal(diagnostic?.runId, result.state.snapshots[0].batchId);
  assert.equal(diagnostic?.failures[0].code, "COMMAND_TIMEOUT");
  const raw = await readFile(storagePath, "utf8");
  assert.doesNotMatch(raw, /SECRET_COOKIE|stderr|stdout/);
  assert.deepEqual((await readXhsState(storagePath)).diagnostics, result.state.diagnostics);
  assert.equal(await readFile(storagePath, "utf8"), raw);
  assert.equal((await collectXhs({ storagePath, readPage: async () => { throw new Error("must not access"); } })).outcome, "paused");
  await resumeXhsAfterReview(storagePath);
  const success = await collectXhs({ storagePath, scheduled: true, now: () => sunday + 86400000, wait: async () => {}, readPage: async (query) => page(query) });
  assert.equal(success.state.status, "completed");
  assert.deepEqual(success.state.diagnostics, result.state.diagnostics);
  assert.deepEqual(success.state.snapshots[0], result.state.snapshots[0]);
});

test("diagnostic validation allows only predefined fields and codes", () => {
  const detail = xhsFailureDetail("eval", { code: "SECRET_COOKIE", stderr: "private contents", signal: "SECRET_COOKIE" });
  assert.equal(detail.code, "UNKNOWN");
  assert.equal(detail.signal, null);
  assert.equal(detail.timedOut, false);
  assert.deepEqual(parseXhsFailureDetails([{ ...detail, stderr: "SECRET_COOKIE" }]), [detail]);
  for (const invalid of [{ ...detail, code: "SECRET_COOKIE" }, { ...detail, step: "https://private.example" }, { ...detail, timedOut: "yes" }, { ...detail, exitCode: 999 }]) assert.throws(() => parseXhsFailureDetails([invalid]), /诊断/);
});
