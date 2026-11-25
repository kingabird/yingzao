import assert from "node:assert/strict";
import test from "node:test";
import { assetCorsHeaders } from "./capture-api";
import { parseSingleRange } from "./asset-file";

test("asset CORS allows the installed extension workflow without opening web origins", () => {
  assert.deepEqual(assetCorsHeaders("chrome-extension://abcdefghijklmnopabcdefghijklmnop"), {
    "access-control-allow-origin": "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "Origin",
  });
  assert.deepEqual(assetCorsHeaders("https://malicious.example"), {});
});

test("single range parser supports bounded and suffix ranges", () => {
  assert.deepEqual(parseSingleRange("bytes=10-19", 100), { start: 10, end: 19 });
  assert.deepEqual(parseSingleRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseSingleRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.equal(parseSingleRange("bytes=100-101", 100), undefined);
  assert.equal(parseSingleRange("bytes=0-1,4-5", 100), undefined);
});
