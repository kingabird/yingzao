import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TopicRadarClient from "@/app/topic-radar/topic-radar-client";
import { radarFixture, radarBatchFixture } from "./test-support/topic-radar-fixture";

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

test("report can filter by direction and saved interest, with a recoverable empty state", async () => {
  const report = radarFixture();
  report.topics.push({ ...report.topics[0], key: "art-topic", title: "艺术构思", category: "艺术灵感", signal: "forecast" });
  const user = userEvent.setup();
  render(<TopicRadarClient report={report} initialFeedback={{ "test-topic": "interested" }} />);
  await user.click(screen.getByText("筛选选题"));
  await user.click(within(screen.getByRole("group", { name: "选题方向" })).getByRole("button", { name: "艺术灵感" }));
  assert.equal(screen.queryByRole("heading", { name: "复古发饰" }), null);
  await user.click(within(screen.getByRole("group", { name: "选题标记" })).getByRole("button", { name: "想做" }));
  assert.ok(screen.getByRole("heading", { name: "当前筛选下没有选题" }));
  await user.click(screen.getByRole("button", { name: "清除筛选" }));
  assert.equal(screen.getAllByRole("article").length, 2);
});

test("failed feedback is not shown as saved and retry persists the confirmed status", async () => {
  const user = userEvent.setup();
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1 ? Response.json({ error: "标记未保存，请重试" }, { status: 500 }) : Response.json({ feedback: { "test-topic": "interested" } });
  render(<TopicRadarClient report={radarFixture()} initialFeedback={{}} />);
  const button = within(screen.getByRole("group", { name: "复古发饰的标记" })).getByRole("button", { name: "想做" });
  await user.click(button);
  assert.ok(await screen.findByRole("alert"));
  assert.equal(button.getAttribute("aria-pressed"), "false");
  await user.click(button);
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(calls, 2);
});

test("historical unsigned Xiaohongshu sources are labeled as title searches, not direct note links", async () => {
  const report = radarFixture();
  report.topics[0].sources[0].url = "https://www.xiaohongshu.com/explore/6a83e8c3000000002402fa0d";
  const user = userEvent.setup();
  render(<TopicRadarClient report={report} initialFeedback={{}} />);
  await user.click(screen.getByText("来源依据 · 1"));
  const link = screen.getByRole("link", { name: /按标题查找/ });
  assert.equal(new URL(link.getAttribute("href")!).searchParams.get("keyword"), report.topics[0].sources[0].title);
  assert.ok(screen.getByText(/原记录缺少完整访问链接/));
});

test("batch overview, backup reasons and raw samples remain distinct while filtering", async () => {
  const report = radarBatchFixture(), user = userEvent.setup();
  render(<TopicRadarClient report={report} initialFeedback={{ "test-topic": "interested" }} />);
  await user.click(screen.getByText("采集记录与范围"));
  const overview = screen.getByRole("region", { name: "采集概况" });
  assert.match(overview.textContent!, /3 条原始样本/);
  assert.match(overview.textContent!, /2 条去重样本/);
  assert.match(overview.textContent!, /最近一周/);
  assert.match(overview.textContent!, /未记录/);
  assert.ok(within(screen.getByRole("region", { name: "备选方向" })).getByText(report.topics[1].backupReason!));
  assert.ok(within(screen.getByRole("region", { name: "优先选题" })).getAllByText("仅读搜索卡片").length);
  await user.click(screen.getByText("原始样本 · 3 条记录 / 2 条去重样本"));
  const samples = screen.getByRole("region", { name: "本批原始样本" });
  assert.equal(within(samples).getAllByRole("link").length, 3);
  assert.match(samples.textContent!, /点赞显示 未显示/);
  await user.click(screen.getByText("筛选选题"));
  await user.click(within(screen.getByRole("group", { name: "选题标记" })).getByRole("button", { name: "想做" }));
  assert.equal(screen.getAllByRole("article").length, 1);
  assert.equal(within(samples).getAllByRole("link").length, 3);
});

test("legacy reports disclose missing batch and review data instead of claiming recent sampling", async () => {
  const user = userEvent.setup();
  render(<TopicRadarClient report={radarFixture()} initialFeedback={{}} />);
  assert.ok(screen.getByText("历史简报未记录采集批次"));
  await user.click(screen.getByText("采集记录与范围"));
  assert.match(screen.getByRole("region", { name: "采集概况" }).textContent!, /未记录采集批次/);
  assert.ok(screen.getAllByText("核对状态未记录").length);
  assert.equal(screen.queryByText("最近一周"), null);
});

test("collection details stay collapsed and active filters remain visible without hiding topics", async () => {
  const report = radarBatchFixture(), user = userEvent.setup();
  render(<TopicRadarClient report={report} initialFeedback={{ "test-topic": "interested" }} />);
  assert.equal(screen.getByText("采集记录与范围").closest("details")!.open, false);
  assert.equal(screen.getByText(report.coverage).closest("details")!.open, false);
  assert.equal(screen.getByText("排序或时间范围未完整记录；部分关键词未完整采集").closest("details")!.open, false);
  assert.equal(screen.getAllByRole("article").length, 2);
  const filterSummary = screen.getByText("筛选选题"), filters = filterSummary.closest("details")!;
  assert.equal(filters.open, false);
  await user.click(filterSummary);
  await user.click(within(screen.getByRole("group", { name: "选题标记" })).getByRole("button", { name: "想做" }));
  await user.click(filterSummary);
  assert.equal(filters.open, false);
  assert.match(filterSummary.textContent!, /想做/);
  assert.equal(screen.getAllByRole("article").length, 1);
  await user.click(filterSummary);
  assert.equal(within(screen.getByRole("group", { name: "选题标记" })).getByRole("button", { name: "想做" }).getAttribute("aria-pressed"), "true");
});

test("own-account topics are excluded from recommendations and counts while raw samples remain labeled", async () => {
  const report = radarBatchFixture(), user = userEvent.setup();
  const sample = report.batch!.queries[0].samples[0];
  sample.author = "乔万尼的罐头";
  sample.url = "https://www.xiaohongshu.com/explore/6a83e8c3000000002402fa0d";
  render(<TopicRadarClient report={report} initialFeedback={{ "test-topic": "interested" }} />);
  assert.equal(screen.queryByRole("heading", { name: report.topics[0].title }), null);
  assert.equal(screen.getAllByRole("article").length, 1);
  assert.ok(screen.getByText("已排除 1 个引用自有账号的选题。"));
  assert.ok(screen.getByText("显示 1 / 1 个选题"));
  await user.click(screen.getByText("采集记录与范围"));
  assert.ok(screen.getByText("排除自有账号后，当前保留 0 个优先选题和 1 个备选方向。"));
  assert.equal(screen.queryByText(report.summary), null);
  assert.ok(screen.getByText("1 条去重样本来自自有账号，已排除出选题筛选；其余 1 条可参与筛选。"));
  await user.click(screen.getByText("原始样本 · 3 条记录 / 2 条去重样本"));
  const samples = screen.getByRole("region", { name: "本批原始样本" });
  assert.equal(within(samples).getAllByRole("link").length, 3);
  assert.equal(within(samples).getAllByText("自有账号 · 已排除，不参与选题筛选").length, 2);
});

test("a batch with no eligible topics has one actionable empty state", () => {
  const report = radarBatchFixture();
  report.topics = [];
  render(<TopicRadarClient report={report} initialFeedback={{}} />);
  assert.ok(screen.getByRole("heading", { name: "本期暂无合格选题" }));
  assert.equal(screen.queryByRole("region", { name: "优先选题" }), null);
  assert.equal(screen.queryByRole("region", { name: "备选方向" }), null);
  assert.equal(screen.queryByRole("heading", { name: "当前筛选下没有选题" }), null);
});
