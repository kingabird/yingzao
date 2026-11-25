import assert from "node:assert/strict";
import test from "node:test";
import { xhsBatchIds, xhsRadarBatch } from "./topic-radar-batch";
import type { XhsState } from "./topic-radar-xhs";

test("batch export takes the latest link revision within one batch without mixing newer searches", () => {
  const row = { id: "6a83e8c3000000002402fa0d", title: "原笔记", author: "作者", url: "https://www.xiaohongshu.com/explore/6a83e8c3000000002402fa0d", likes: null, publishedText: "08-18" };
  const snapshot = { query: "AI写真", observedAt: "2026-09-16T06:03:35.792Z", searchUrl: "https://www.xiaohongshu.com/search_result/?keyword=AI写真", rows: [row] };
  const state: XhsState = { status: "completed", message: "测试", runId: null, lastAttemptAt: null, lastScheduledDate: null, snapshots: [snapshot, { ...snapshot, rows: [{ ...row, url: `${row.url}?xsec_token=verified`, linkVerifiedAt: "2026-09-16T06:45:00Z" }] }, { ...snapshot, batchId: "new-run", observedAt: "2026-09-20T00:00:00Z", rows: [{ ...row, title: "后一次结果" }] }] };
  const ids = xhsBatchIds(state);
  assert.equal(ids.length, 2);
  const batch = xhsRadarBatch(state, ids[0]);
  assert.equal(batch.queries[0].samples.length, 1);
  assert.equal(batch.queries[0].samples[0].title, "原笔记");
  assert.match(batch.queries[0].samples[0].url, /xsec_token/);
  assert.equal(batch.queries[0].samples[0].review?.level, "link");
  assert.equal(batch.queries[0].sort, null);
  assert.equal(batch.queries[0].observedAt, snapshot.observedAt);
  assert.equal(xhsRadarBatch(state, "new-run").queries[0].samples[0].review?.level, "card");
  assert.throws(() => xhsRadarBatch(state, "absent"), /找不到/);
});
