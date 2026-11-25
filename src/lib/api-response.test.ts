import assert from "node:assert/strict";
import test from "node:test";
import { apiError, localRequestErrorResponse } from "./api-response";
import { LocalRequestPolicyError } from "./local-request-policy";

test("apiError returns a stable error code and optional transport headers", async () => {
  const response = apiError(403, "untrusted_origin", "不允许从这个来源修改映造数据", {
    "access-control-allow-origin": "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
  });

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: "不允许从这个来源修改映造数据",
    code: "untrusted_origin",
  });
  assert.equal(response.headers.get("access-control-allow-origin"), "chrome-extension://abcdefghijklmnopabcdefghijklmnop");
});

test("localRequestErrorResponse maps only policy failures", async () => {
  const response = localRequestErrorResponse(new LocalRequestPolicyError(415, "unsupported_media_type", "请求内容类型不受支持"));
  assert.ok(response);
  assert.equal(response.status, 415);
  assert.deepEqual(await response.json(), {
    error: "请求内容类型不受支持",
    code: "unsupported_media_type",
  });
  assert.equal(localRequestErrorResponse(new Error("domain failure")), undefined);
});
