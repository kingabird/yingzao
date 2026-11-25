import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { usePromptDetail } from "@/app/prompts/use-prompt-detail";
import { poseAssetFixture } from "./test-support/digital-asset-fixtures";

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

test("pose draft survives library loading and writes its exact reference only on explicit save", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const pose = poseAssetFixture();
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (url === "/api/articles") return Response.json({ articles: [] });
    if (url === "/api/pose-assets") return Response.json({ poses: [pose] });
    if (url === "/api/prompts" && init?.method === "POST") return Response.json({ ...JSON.parse(String(init.body)), id: "saved", createdAt: "now", updatedAt: "now", versions: [] });
    throw new Error(`Unexpected request ${url}`);
  };
  const seed = { poseName: pose.name, poseReference: { poseId: pose.id, variantId: "original" } };
  const { result } = renderHook(() => usePromptDetail({ poseSeed: seed }));
  const selected = () => result.current.editor.selected;
  await act(async () => {});
  assert.equal(selected(), null);
  assert.equal(result.current.editor.selectedPoseVariant?.id, "original");
  assert.equal(calls.every((call) => !call.init?.method || call.init.method === "GET"), true);
  await act(async () => { result.current.editor.setDraft((draft) => ({ ...draft, positive: "portrait with the selected pose" })); });
  await act(async () => { await result.current.editor.save("draft"); });
  const writes = calls.filter((call) => call.init?.method === "POST");
  assert.equal(writes.length, 1);
  const payload = JSON.parse(String(writes[0].init?.body));
  assert.deepEqual(payload.generation.settings.poseReference, seed.poseReference);
  assert.deepEqual(payload.generation.settings.referenceAssets, []);
  assert.equal(selected()?.id, "saved");
});
