import assert from "node:assert/strict";
import test from "node:test";
import { applyParagraphBreaks, assertFormattingPreservesText, buildCaptureFormattingRequest, parseCaptureFormatting } from "./capture-formatting";

test("formatting request permits only semantic line breaks before the separate import step", () => {
  const request = buildCaptureFormattingRequest({
    sourceText: "first sentence. second sentence.",
    model: "gpt-5.6-sol",
    reasoningEffort: "high",
  });

  assert.match(request, /只根据语义判断段落边界/);
  assert.match(request, /paragraphBreakOffsets/);
  assert.match(request, /"flatText":"first sentence\. second sentence\."/);
});

test("formatting parser accepts exactly the schema result", () => {
  assert.deepEqual(parseCaptureFormatting('{"paragraphBreakOffsets":[5,11]}'), { paragraphBreakOffsets: [5, 11] });
  assert.throws(() => parseCaptureFormatting('{"paragraphBreakOffsets":[0]}'), /分段位置/);
  assert.throws(() => parseCaptureFormatting('{"paragraphBreakOffsets":[5],"extra":true}'), /未知字段/);
});

test("formatting reconstructs top-aligned paragraphs without changing text content", () => {
  const formatted = applyParagraphBreaks("First sentence. Second sentence.", [15]);
  assert.equal(formatted, "First sentence. \n\nSecond sentence.");
  assert.equal(assertFormattingPreservesText("First sentence. Second sentence.", formatted), formatted);
  assert.equal(applyParagraphBreaks("  A\n    B\n\n\tC", []), "A\nB\n\nC");
  assert.throws(() => assertFormattingPreservesText("A B", "AB"), /完整保留原文文字/);
  assert.throws(() => assertFormattingPreservesText("Hello", "hello"), /完整保留原文文字/);
});

test("formatting retains existing line breaks while adding a Chinese paragraph boundary", () => {
  const source = "人物坐在窗边\n光线柔和";
  const formatted = applyParagraphBreaks(source, [2]);

  assert.equal(formatted, "人物\n\n坐在窗边\n光线柔和");
  assert.equal(assertFormattingPreservesText(source, formatted), formatted);
});
