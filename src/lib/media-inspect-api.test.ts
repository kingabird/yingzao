import assert from "node:assert/strict";
import test from "node:test";
import { handleMediaInspectOptions, handleMediaInspectPost } from "./media-inspect-api";

const extension = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

function request(body: string, origin = extension, contentType = "application/json") {
  return new Request("http://127.0.0.1:3000/api/media/inspect", { method: "POST", body, headers: { origin, "content-type": contentType } });
}

test("media inspection API accepts extension JSON and returns groups", async () => {
  const response = await handleMediaInspectPost(request(JSON.stringify({ sourceUrls: ["https://cdn.test/master.m3u8"], posterUrl: "https://cdn.test/poster.jpg" })), async (_urls, options) => [{ key: "one", variants: [], posterUrl: options?.posterUrl || "" }]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), extension);
  assert.deepEqual(await response.json(), { videoGroups: [{ key: "one", variants: [], posterUrl: "https://cdn.test/poster.jpg" }] });
});

test("media inspection API rejects unrelated origins and malformed requests", async () => {
  const foreignOrigin = await handleMediaInspectPost(request("{}", "https://malicious.example"));
  assert.equal(foreignOrigin.status, 403);
  assert.deepEqual(await foreignOrigin.json(), { error: "不允许从这个来源修改映造数据", code: "untrusted_origin" });
  const wrongContentType = await handleMediaInspectPost(request("{}", extension, "text/plain"));
  assert.equal(wrongContentType.status, 415);
  assert.equal((await wrongContentType.json() as { code?: string }).code, "unsupported_media_type");
  assert.equal((await handleMediaInspectPost(request("{bad"))).status, 400);
  assert.equal((await handleMediaInspectPost(request(JSON.stringify({ sourceUrls: Array(21).fill("https://cdn.test/a.m3u8") })))).status, 400);
  assert.equal((await handleMediaInspectPost(request(JSON.stringify({ sourceUrls: ["file:///tmp/a.m3u8"] })))).status, 400);
});

test("media inspection API reports remote inspection failures without creating data", async () => {
  const response = await handleMediaInspectPost(request(JSON.stringify({ sourceUrls: ["https://cdn.test/a.m3u8"] })), async () => { throw new Error("upstream unavailable"); });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "upstream unavailable" });
});

test("media inspection API exposes extension preflight", () => {
  const response = handleMediaInspectOptions(new Request("http://127.0.0.1:3000/api/media/inspect", { method: "OPTIONS", headers: { origin: extension } }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), extension);
});
