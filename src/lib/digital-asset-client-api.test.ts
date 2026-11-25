import assert from "node:assert/strict";
import test from "node:test";
import { ApiClientError } from "./api-client";
import { assignDigitalAssetOutfit, deleteDigitalAssetLink, deleteDigitalAssetReference, revealDigitalAssetFolder, setDigitalAssetArchived, updateDigitalAssetRecord, uploadDigitalAssetReference } from "./digital-asset-client-api";

test("digital asset metadata writes preserve base revisions and encode identifiers", async () => {
  const calls: Array<{ url: string; method?: string; body: unknown }> = [];
  const fetcher: typeof fetch = async (url, init) => { calls.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) }); return Response.json({ id: "asset" }); };
  await updateDigitalAssetRecord("asset/id", { name: "draft", kind: "character" }, 7, fetcher);
  await setDigitalAssetArchived("asset/id", true, 8, fetcher);
  assert.deepEqual(calls, [
    { url: "/api/digital-assets/asset%2Fid", method: "PUT", body: { name: "draft", kind: "character", expectedRevision: 7 } },
    { url: "/api/digital-assets/asset%2Fid", method: "PATCH", body: { archived: true, expectedRevision: 8 } },
  ]);
});

test("reference uploads preserve multipart boundaries and expose conflict details", async () => {
  const form = new FormData();
  form.set("file", new File(["fixture"], "reference.png", { type: "image/png" }));
  await assert.rejects(uploadDigitalAssetReference("asset", form, async (_url, init) => {
    assert.equal(init?.body, form);
    assert.equal(new Headers(init?.headers).has("content-type"), false);
    return Response.json({ error: "冲突", code: "revision_conflict" }, { status: 409 });
  }), (error: unknown) => error instanceof ApiClientError && error.status === 409 && error.code === "revision_conflict");
});

test("outfit assignment and link removal retain their distinct payloads", async () => {
  const calls: RequestInit[] = [];
  const fetcher: typeof fetch = async (_url, init) => { calls.push(init!); return Response.json({ id: "asset" }); };
  await assignDigitalAssetOutfit("asset", { groupId: null, referenceIds: ["ref"] }, fetcher);
  await deleteDigitalAssetLink("asset", { targetType: "video-project", targetId: "video" }, fetcher);
  assert.equal(calls[0].method, "PATCH");
  assert.deepEqual(JSON.parse(String(calls[0].body)), { groupId: null, referenceIds: ["ref"] });
  assert.equal(calls[1].method, "DELETE");
  assert.deepEqual(JSON.parse(String(calls[1].body)), { targetType: "video-project", targetId: "video" });
});

test("reference deletion is scoped to its owner and Finder uses a bodyless POST", async () => {
  const calls: Array<{ url: string; method?: string; body: unknown }> = [];
  const fetcher: typeof fetch = async (url, init) => { calls.push({ url: String(url), method: init?.method, body: init?.body }); return Response.json({}); };
  await deleteDigitalAssetReference("asset/id", "ref/id", fetcher);
  await revealDigitalAssetFolder("asset/id", fetcher);
  assert.deepEqual(calls, [
    { url: "/api/digital-assets/asset%2Fid/references/ref%2Fid", method: "DELETE", body: undefined },
    { url: "/api/digital-assets/asset%2Fid/reveal-folder", method: "POST", body: undefined },
  ]);
});
