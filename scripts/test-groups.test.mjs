import assert from "node:assert/strict";
import test from "node:test";

const testGroups = await import("./test-groups.mjs").catch(() => ({}));

test("test groups discover every related file without mixing unrelated domains", () => {
  assert.equal(typeof testGroups.selectTestFiles, "function");

  const files = [
    "article-client-state.test.ts",
    "article-navigation.test.ts",
    "articles.test.ts",
    "prompt-article-link-api.test.ts",
    "wechat-list-layout.source.test.ts",
    "xiaohongshu-publisher.test.ts",
    "video-detail-layout.source.test.ts",
    "video-workspace-api.test.ts",
    "videos.test.ts",
    "captures.test.ts",
  ];

  assert.deepEqual(testGroups.selectTestFiles(files, "articles"), files.slice(0, 6));
  assert.deepEqual(testGroups.selectTestFiles(files, "video-projects"), files.slice(6, 8));
  assert.deepEqual(testGroups.selectTestFiles(files, "videos"), files.slice(6, 9));
  assert.deepEqual(testGroups.selectTestFiles(files, "source-contracts"), [
    "video-detail-layout.source.test.ts",
    "wechat-list-layout.source.test.ts",
  ]);
});

test("DOM test group discovers rendered component tests only", () => {
  const files = [
    "confirmation-dialog.dom.test.tsx",
    "image-preview-dialog.dom.test.tsx",
    "confirmation-dialog.source.test.ts",
    "dialog-return-focus.test.ts",
  ];

  assert.deepEqual(testGroups.selectTestFiles(files, "dom"), files.slice(0, 2));
});

test("unit and DOM discovery cover every test exactly once, including plain TSX files", () => {
  const files = ["assets.test.ts", "image-overlay-actions.test.tsx", "publication-bridge.dom.test.tsx", "topic-radar-xhs.dom.test.ts", "layout.source.test.ts", "helpers.ts"];
  const unit = testGroups.selectTestFiles(files, "unit");
  const dom = testGroups.selectTestFiles(files, "dom");
  assert.ok(unit.includes("image-overlay-actions.test.tsx"));
  assert.ok(dom.includes("topic-radar-xhs.dom.test.ts"));
  assert.deepEqual([...unit, ...dom].sort(), files.slice(0, -1).sort());
  assert.equal(new Set([...unit, ...dom]).size, unit.length + dom.length);
});
