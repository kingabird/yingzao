import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseRadarReport, radarBatchStats } from "./topic-radar-schema";
import { publishRadarReport, readRadarFeedback, readRadarReports, saveRadarFeedback } from "./topic-radar";
import { radarFixture, radarBatchFixture } from "./test-support/topic-radar-fixture";
import { POST } from "../app/api/topic-radar/feedback/route";

test("report validation rejects missing evidence, unsafe URLs, duplicate topics and future observations", () => {
  const valid = radarFixture();
  assert.equal(parseRadarReport(valid).topics[0].title, "复古发饰");
  for (const url of ["javascript:alert(1)", "data:text/html,test", "https://user:secret@example.com"]) {
    const report = radarFixture(); report.topics[0].sources[0].url = url;
    assert.throws(() => parseRadarReport(report), /网页地址/);
  }
  const noEvidence = radarFixture(); noEvidence.topics[0].sources = [];
  assert.throws(() => parseRadarReport(noEvidence), /列表/);
  assert.throws(() => parseRadarReport({ ...valid, topics: [...valid.topics, ...valid.topics] }), /重复/);
  const future = radarFixture(); future.topics[0].sources[0].observedAt = "2026-09-17T00:00:00Z";
  assert.throws(() => parseRadarReport(future), /晚于/);
  assert.throws(() => parseRadarReport({ ...valid, id: "../escape" }), /编号/);
});

test("published reports preserve history, sort by time and isolate malformed files", async () => {
  const directory = await mkdtemp(join(tmpdir(), "radar-reports-"));
  try {
    await publishRadarReport(radarFixture("older"), directory);
    await publishRadarReport({ ...radarFixture("newer"), generatedAt: "2026-09-17T04:00:00Z" }, directory);
    await assert.rejects(() => publishRadarReport({ ...radarFixture("older"), title: "覆盖" }, directory), { code: "EEXIST" });
    await writeFile(join(directory, "broken.json"), "{");
    await writeFile(join(directory, "mismatched.json"), JSON.stringify(radarFixture()));
    const result = await readRadarReports(directory);
    assert.deepEqual(result.reports.map((report) => report.id), ["newer", "older"]);
    assert.equal(result.reports[1].title, "选题样报");
    assert.deepEqual(result.invalidFiles.sort(), ["broken.json", "mismatched.json"]);
    assert.equal((await readdir(directory)).some((name) => name.endsWith(".pending")), false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("new reports reject own-account recommendations while historical files and feedback are preserved", async () => {
  const directory = await mkdtemp(join(tmpdir(), "radar-own-account-"));
  try {
    const report = radarFixture("own-account-history");
    report.topics[0].sources[0] = { ...report.topics[0].sources[0], url: "https://www.xiaohongshu.com/explore/6a83e8c3000000002402fa0d", publisher: "小红书 · 乔万尼的罐头" };
    await assert.rejects(() => publishRadarReport(report, directory), /自有账号/);
    assert.deepEqual(await readdir(directory), []);
    const raw = JSON.stringify(report), path = join(directory, `${report.id}.json`);
    await writeFile(path, raw);
    const result = await readRadarReports(directory);
    assert.equal(result.invalidFiles.length, 0);
    assert.equal(result.reports[0].topics.length, 1);
    await assert.rejects(() => saveRadarFeedback({ reportId: report.id, key: report.topics[0].key, status: "interested" }, { reportsPath: directory, feedbackPath: join(directory, "feedback.json") }), /找不到/);
    assert.equal(await readFile(path, "utf8"), raw);
    assert.deepEqual(await readdir(directory), [`${report.id}.json`]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("batch reports preserve raw cross-query duplicates, evidence gaps and selection groups", () => {
  const report = parseRadarReport(radarBatchFixture());
  assert.deepEqual(radarBatchStats(report.batch!), { raw: 3, unique: 2 });
  assert.equal(report.batch!.queries[1].sort, null);
  assert.equal(report.batch!.queries[1].samples[0].likes, null);
  assert.equal(report.topics[1].placement, "backup");
  assert.ok(report.topics[1].backupReason);
  assert.equal(report.topics[1].sources[0].review, undefined);
  assert.equal(parseRadarReport(radarFixture()).batch, undefined);
  assert.equal(parseRadarReport({ ...report, topics: [] }).topics.length, 0);
  const noReason = radarBatchFixture(); delete noReason.topics[1].backupReason;
  assert.throws(() => parseRadarReport(noReason), /文本/);
  const outside = radarBatchFixture(); outside.topics[0].sampleIds = ["other-batch-sample"];
  assert.throws(() => parseRadarReport(outside), /批次之外/);
  const duplicate = radarBatchFixture(); duplicate.batch!.queries[0].samples.push(duplicate.batch!.queries[0].samples[0]);
  assert.throws(() => parseRadarReport(duplicate), /编号重复/);
  const unsafe = radarBatchFixture(); unsafe.batch!.queries[0].samples[0].url = "javascript:alert(1)";
  assert.throws(() => parseRadarReport(unsafe), /网页地址/);
  const future = radarBatchFixture(); future.batch!.queries[0].samples[0].review!.checkedAt = "2026-09-17T00:00:00Z";
  assert.throws(() => parseRadarReport(future), /晚于/);
});

test("missing report directory is empty without creating data", async () => {
  const directory = await mkdtemp(join(tmpdir(), "radar-empty-"));
  try { assert.deepEqual(await readRadarReports(join(directory, "absent")), { reports: [], invalidFiles: [] }); }
  finally { await rm(directory, { recursive: true, force: true }); }
});

test("feedback persists, cancels, rejects unknown topics and retains concurrent marks", async () => {
  const directory = await mkdtemp(join(tmpdir(), "radar-feedback-"));
  const options = { reportsPath: join(directory, "reports"), feedbackPath: join(directory, "feedback.json") };
  try {
    const report = radarFixture(); report.topics.push({ ...report.topics[0], key: "second-topic" });
    await publishRadarReport(report, options.reportsPath);
    await Promise.all([saveRadarFeedback({ reportId: report.id, key: "test-topic", status: "interested" }, options), saveRadarFeedback({ reportId: report.id, key: "second-topic", status: "done" }, options)]);
    assert.deepEqual(await readRadarFeedback(options.feedbackPath), { "test-topic": "interested", "second-topic": "done" });
    await saveRadarFeedback({ reportId: report.id, key: "test-topic", status: null }, options);
    assert.deepEqual(await readRadarFeedback(options.feedbackPath), { "second-topic": "done" });
    await assert.rejects(() => saveRadarFeedback({ reportId: report.id, key: "missing", status: "done" }, options), /找不到/);
    await assert.rejects(() => saveRadarFeedback({ reportId: report.id, key: "test-topic", status: "invalid" }, options), /标记无效/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("feedback endpoint rejects cross-origin and malformed requests before writes", async () => {
  const response = await POST(new Request("http://localhost:3000/api/topic-radar/feedback", { method: "POST", headers: { origin: "https://example.com", "content-type": "application/json" }, body: "{}" }));
  assert.equal(response.status, 403);
  const malformed = await POST(new Request("http://localhost:3000/api/topic-radar/feedback", { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" }, body: "{" }));
  assert.equal(malformed.status, 400);
});
