import assert from "node:assert/strict";
import test from "node:test";
import { handoffPublication, publicationPlatforms, waitForPublicationFill } from "./publication-bridge";

for (const platform of ["xiaohongshu", "douyin"] as const) {
  test(`${platform}: handoff validates acknowledgments and removes its listener`, async t => {
    const remove = t.mock.method(window, "removeEventListener");
    const post = t.mock.method(window, "postMessage", () => {});
    const promise = handoffPublication({ platform, publicationId: "publication", handoffToken: "token", publicationSource: "pose" });
    const message = post.mock.calls[0].arguments[0] as { requestId: string; publicationSource: string };
    assert.equal(message.publicationSource, "pose");
    const data = { type: publicationPlatforms[platform].ack, requestId: message.requestId, ok: true };
    window.dispatchEvent(new window.MessageEvent("message", { data: null, origin: window.location.origin, source: window }));
    window.dispatchEvent(new window.MessageEvent("message", { data, origin: "https://other.example", source: window }));
    window.dispatchEvent(new window.MessageEvent("message", { data: { ...data, requestId: "wrong" }, origin: window.location.origin, source: window }));
    assert.equal(remove.mock.callCount(), 0);
    window.dispatchEvent(new window.MessageEvent("message", { data, origin: window.location.origin, source: window }));
    await promise;
    assert.equal(remove.mock.calls.filter(call => call.arguments[0] === "message").length, 1);
  });
}

test("handoff timeout removes its listener before a retry", async t => {
  t.mock.method(window, "postMessage", () => {});
  const remove = t.mock.method(window, "removeEventListener");
  for (let i = 0; i < 2; i++) {
    await assert.rejects(handoffPublication({ platform: "xiaohongshu", publicationId: "p", handoffToken: "token", timeoutMs: 1 }), /未响应/);
  }
  assert.equal(remove.mock.calls.filter(call => call.arguments[0] === "message").length, 2);
});

test("cancelled handoffs and synchronous transport failures clean up", async t => {
  const post = t.mock.method(window, "postMessage", () => {});
  const remove = t.mock.method(window, "removeEventListener");
  const controller = new AbortController();
  const promise = handoffPublication({ platform: "douyin", publicationId: "p", handoffToken: "token", signal: controller.signal });
  controller.abort();
  await assert.rejects(promise, { name: "AbortError" });
  post.mock.mockImplementation(() => { throw new Error("transport unavailable"); });
  await assert.rejects(handoffPublication({ platform: "douyin", publicationId: "p", handoffToken: "token" }), /transport unavailable/);
  assert.equal(remove.mock.calls.filter(call => call.arguments[0] === "message").length, 2);
});

test("publication polling returns the actual fill state and stops on cancellation", async () => {
  const filled = { state: "awaiting-confirmation" };
  assert.equal(await waitForPublicationFill("xiaohongshu", async () => filled), filled);
  const controller = new AbortController();
  let reads = 0;
  await assert.rejects(waitForPublicationFill("douyin", async () => { reads++; controller.abort(); return { state: "filling" }; }, controller.signal), { name: "AbortError" });
  assert.equal(reads, 1);
});
