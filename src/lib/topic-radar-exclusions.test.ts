import assert from "node:assert/strict";
import test from "node:test";
import { isOwnRadarSource, selectRadarTopics } from "./topic-radar-exclusions";
import { radarBatchFixture, radarFixture } from "./test-support/topic-radar-fixture";

const note = "6a83e8c3000000002402fa0d";
const url = `https://www.xiaohongshu.com/explore/${note}`;

test("own accounts match exact platform and author, including historical publisher metadata", () => {
  assert.equal(isOwnRadarSource({ url, author: " 乔万尼的罐头 " }), true);
  assert.equal(isOwnRadarSource({ url, publisher: "小红书 · 乔万尼的罐头" }), true);
  assert.equal(isOwnRadarSource({ url, author: "乔万尼的罐头粉丝" }), false);
  assert.equal(isOwnRadarSource({ url, author: "其他作者" }), false);
  assert.equal(isOwnRadarSource({ url, publisher: "小红书" }), false);
  assert.equal(isOwnRadarSource({ url: "https://example.com/note", author: "乔万尼的罐头" }), false);
  assert.equal(isOwnRadarSource({ url: "https://xiaohongshu.com.example.com/note", author: "乔万尼的罐头" }), false);
});

test("batch identity excludes own samples through references and signed or unsigned note links without mutating history", () => {
  const report = radarBatchFixture();
  const sample = report.batch!.queries[0].samples[0];
  sample.url = url; sample.author = "乔万尼的罐头";
  // The fixture shares this raw sample across queries. Its duplicate stays raw.
  const before = structuredClone(report);
  assert.deepEqual(selectRadarTopics(report).topics.map((topic) => topic.key), ["backup-topic"]);
  assert.deepEqual(report, before);
  delete report.topics[0].sampleIds;
  report.topics[0].sources[0].url = `https://www.xiaohongshu.com/search_result/${note}?xsec_token=preserved`;
  assert.equal(selectRadarTopics(report).excluded.length, 1);
  report.topics[0].sources[0].url = "https://example.com/explore/6a83e8c3000000002402fa0d";
  assert.equal(selectRadarTopics(report).excluded.length, 0);
});

test("mixed-source topics require review while names appearing only in topic titles do not exclude them", () => {
  const report = radarFixture();
  report.topics[0].title = "乔万尼的罐头风格分析";
  assert.equal(selectRadarTopics(report).topics.length, 1);
  report.topics[0].sources.push({ ...report.topics[0].sources[0], url, publisher: "小红书 · 乔万尼的罐头" });
  assert.equal(selectRadarTopics(report).topics.length, 0);
  assert.equal(selectRadarTopics(report).excluded.length, 1);
});
