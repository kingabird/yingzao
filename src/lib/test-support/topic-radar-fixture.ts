import type { RadarReport } from "../topic-radar-schema";

export function radarFixture(id = "2026-09-16-sample"): RadarReport {
  return {
    schemaVersion: 1, id, generatedAt: "2026-09-16T04:00:00Z", title: "选题样报", summary: "一组有来源的候选选题", coverage: "官方页面", limitations: ["不代表全网热度"],
    topics: [{
      key: "test-topic", title: "复古发饰", category: "服饰造型", signal: "platform", rationale: "可做对比", angle: "同一人物换发饰", format: "3 张图片", shots: ["正面半身"], keywords: ["headband"],
      sources: [{ title: "趋势页面", publisher: "Pinterest", url: "https://create.pinterest.com/creators/trends/", publishedAt: "未标明", period: "未标明", region: "未标明", observedAt: "2026-09-16T03:00:00Z", evidence: "来源页面列出了发饰" }],
    }],
  };
}

export function radarBatchFixture(): RadarReport {
  const report = radarFixture("test-batch-report");
  const sample = { id: "sample-a", title: "窗边插画", author: "作者甲", url: "https://example.com/note/a", likes: null, publishedAt: null, review: { level: "card" as const, checkedAt: "2026-09-16T03:00:00Z", note: "只读取搜索卡片" } };
  report.batch = { id: "batch-a", source: "测试来源", queries: [
    { keyword: "插画", observedAt: "2026-09-16T03:00:00Z", sort: "综合", period: "最近一周", status: "completed", samples: [sample] },
    { keyword: "东方美学", observedAt: "2026-09-16T03:01:00Z", sort: null, period: null, status: "partial", issue: "页面仅加载部分内容", samples: [sample, { ...sample, id: "sample-b", title: "留白构图", url: "https://example.com/note/b" }] },
  ] };
  report.topics[0] = { ...report.topics[0], title: "窗边的生活叙事", category: "插画与东方美学", placement: "priority", sampleIds: ["sample-a"], sources: [{ ...report.topics[0].sources[0], url: sample.url, review: sample.review }] };
  report.topics.push({ ...report.topics[0], key: "backup-topic", title: "留白中的日常物件", placement: "backup", backupReason: "构图可探索，但需要补充视觉依据", sampleIds: ["sample-b"], sources: [{ ...report.topics[0].sources[0], url: "https://example.com/note/b", review: undefined }] });
  return report;
}
