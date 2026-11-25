import assert from "node:assert/strict";
import test from "node:test";
import { ApiClientError, requestEmpty, requestJson } from "./api-client";

test("requestJson returns a successful JSON response", async () => {
  const value = await requestJson<{ id: string }>("/api/example", undefined, {
    fallbackMessage: "无法读取示例",
    fetcher: async () => Response.json({ id: "example-1" }),
  });

  assert.deepEqual(value, { id: "example-1" });
});

test("requestJson exposes a structured API failure without losing its status or code", async () => {
  await assert.rejects(
    requestJson("/api/example", undefined, {
      fallbackMessage: "无法读取示例",
      fetcher: async () => Response.json(
        { error: "记录不存在", code: "example_not_found" },
        { status: 404 },
      ),
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApiClientError);
      assert.equal(error.message, "记录不存在");
      assert.equal(error.status, 404);
      assert.equal(error.code, "example_not_found");
      return true;
    },
  );
});

test("requestJson uses its safe fallback for an unstructured failure", async () => {
  await assert.rejects(
    requestJson("/api/example", undefined, {
      fallbackMessage: "无法读取示例",
      fetcher: async () => new Response("upstream stack and /private/path", { status: 502 }),
    }),
    (error: unknown) => {
      assert.ok(error instanceof ApiClientError);
      assert.equal(error.message, "无法读取示例");
      assert.equal(error.status, 502);
      assert.equal(error.code, "request_failed");
      return true;
    },
  );
});

test("requestEmpty accepts a bodyless success", async () => {
  const result = await requestEmpty("/api/example", { method: "DELETE" }, {
    fallbackMessage: "无法删除示例",
    fetcher: async () => new Response(null, { status: 204 }),
  });

  assert.equal(result, undefined);
});

test("legacy JSON errors keep their message and status while receiving a fallback code", async () => {
  await assert.rejects(requestJson("/api/example", undefined, {
    fallbackMessage: "保存失败",
    fetcher: async () => Response.json({ error: "资料已更新，请保留修改后重新打开" }, { status: 409 }),
  }), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 409);
    assert.equal(error.code, "request_failed");
    assert.equal(error.message, "资料已更新，请保留修改后重新打开");
    return true;
  });
});
