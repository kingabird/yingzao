import assert from "node:assert/strict";
import test from "node:test";
import { buildSelectionCapture } from "../../extensions/yingzao-capture/capture-payload.mjs";

test("selection capture keeps text and URL without a page title", () => {
  assert.deepEqual(buildSelectionCapture("  cinematic rain  ", "https://source.test/p", "https://tab.test"), {
    kind: "text",
    rawText: "cinematic rain",
    sourceUrl: "https://source.test/p",
  });

  const fallback = buildSelectionCapture("text", "", "https://tab.test");
  assert.equal(fallback.sourceUrl, "https://tab.test");
  assert.equal("sourceTitle" in fallback, false);
});

test("selection capture preserves internal line and paragraph breaks", () => {
  const capture = buildSelectionCapture("\n主体\n镜头缓慢推进\n\n不要文字\n", "https://source.test/p", "");
  assert.equal(capture.rawText, "主体\n镜头缓慢推进\n\n不要文字");
});

test("selection capture safely normalizes non-string input", () => {
  assert.deepEqual(buildSelectionCapture(undefined, undefined, undefined), {
    kind: "text",
    rawText: "",
    sourceUrl: "",
  });
});
