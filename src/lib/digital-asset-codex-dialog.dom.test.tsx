import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRef } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DigitalAssetCodexDialog from "@/app/digital-assets/digital-asset-codex-dialog";
import { digitalAssetFixture, poseAssetFixture } from "@/lib/test-support/digital-asset-fixtures";

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function installDispatchRecorder() {
  const bodies: Array<{ target: string; message: string; images: Array<Record<string, string>> }> = [];
  globalThis.fetch = async (input, init) => {
    if (String(input) === "/api/codex-bridge/dispatch") {
      bodies.push(JSON.parse(String(init?.body)) as typeof bodies[number]);
      return new Response(JSON.stringify({ threadId: "thread-1" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request: ${String(input)}`);
  };
  return bodies;
}

const character = digitalAssetFixture({
  references: [
    { id: "front", label: "正面标准照", role: "identity", fileName: "front.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
    { id: "fixed", label: "黑色西装", role: "outfit", fileName: "fixed.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
    { id: "pose", label: "站姿参考", role: "pose", fileName: "pose.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
  ],
});

const outfit = digitalAssetFixture({
  id: "outfit-a",
  name: "棕白夏日穿搭",
  kind: "outfit",
  references: [
    { id: "outfit-hero", label: "穿搭主图", role: "hero", fileName: "hero.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
    { id: "outfit-detail", label: "腰部细节", role: "detail", fileName: "detail.png", mimeType: "image/png", byteSize: 10, createdAt: "2026-08-30T00:00:00.000Z" },
  ],
});

test("fixed outfit mode prepares a scene without requiring separate identity references", async () => {
  const dispatchBodies = installDispatchRecorder();
  const user = userEvent.setup();

  render(<DigitalAssetCodexDialog asset={character} onClose={() => {}} onSent={() => {}} open outfits={[outfit]} poses={[poseAssetFixture()]} returnFocusRef={createRef<HTMLElement>()} />);

  assert.equal(screen.queryByText("身份参考（必选）"), null);
  await user.click(screen.getByRole("checkbox", { name: "选择固定穿搭黑色西装" }));
  await user.click(screen.getByRole("radio", { name: "选择动作托腮并腿坐姿" }));
  await user.type(screen.getByRole("textbox", { name: "场景" }), "雨后的城市街角");
  await user.type(screen.getByRole("textbox", { name: "构图与景别" }), "全身，平视机位");
  await user.type(screen.getByRole("textbox", { name: "视觉风格" }), "写实时尚摄影");
  await user.click(screen.getByRole("button", { name: "放入当前对话输入框" }));
  await waitFor(() => assert.equal(dispatchBodies.length, 1));

  assert.deepEqual(dispatchBodies[0].images, [
    { type: "digital-asset-reference", assetId: "asset-1", referenceId: "fixed" },
    { type: "pose-variant", poseId: "pose-1", variantId: "neutral-standard" },
  ]);
  assert.ok(dispatchBodies[0].message.includes("【固定穿搭控制】"));
  assert.ok(dispatchBodies[0].message.includes("【动作控制】"));
});

test("new outfit mode combines character identity with one reusable outfit and omits poses", async () => {
  const dispatchBodies = installDispatchRecorder();
  const user = userEvent.setup();

  render(<DigitalAssetCodexDialog asset={character} onClose={() => {}} onSent={() => {}} open outfits={[outfit]} poses={[poseAssetFixture()]} returnFocusRef={createRef<HTMLElement>()} />);

  await user.click(screen.getByRole("radio", { name: "制作新穿搭" }));
  assert.equal(screen.queryByRole("radio", { name: "选择动作托腮并腿坐姿" }), null);
  await user.click(screen.getByRole("checkbox", { name: "选择身份参考正面标准照" }));
  await user.click(screen.getByRole("combobox", { name: "服饰资产" }));
  await user.click(screen.getByRole("option", { name: "棕白夏日穿搭" }));
  await user.click(screen.getByRole("checkbox", { name: "选择服饰素材穿搭主图" }));
  assert.equal((screen.getByRole("textbox", { name: "场景" }) as HTMLInputElement).value, "浅灰无缝摄影棚");
  assert.equal((screen.getByRole("textbox", { name: "构图与景别" }) as HTMLInputElement).value, "全身，平视机位，服装无遮挡");
  await user.click(screen.getByRole("button", { name: "放入当前对话输入框" }));
  await waitFor(() => assert.equal(dispatchBodies.length, 1));

  assert.deepEqual(dispatchBodies[0].images, [
    { type: "digital-asset-reference", assetId: "asset-1", referenceId: "front" },
    { type: "digital-asset-reference", assetId: "outfit-a", referenceId: "outfit-hero" },
  ]);
  assert.ok(dispatchBodies[0].message.includes("【人物身份控制】"));
  assert.ok(dispatchBodies[0].message.includes("服饰资产“棕白夏日穿搭”"));
  assert.equal(dispatchBodies[0].message.includes("【动作控制】"), false);
});

test("choosing an outfit group selects its cover and switching groups discards the previous references", async () => {
  const bodies = installDispatchRecorder();
  const user = userEvent.setup();
  const base = character.references[1];
  const grouped = digitalAssetFixture({
    outfitGroups: [{ id: "summer", name: "夏日", coverReferenceId: "summer-front" }, { id: "office", name: "通勤", coverReferenceId: "office-front" }],
    references: [
      { ...base, id: "summer-front", label: "夏日正面", outfitGroupId: "summer" },
      { ...base, id: "summer-back", label: "夏日背面", outfitGroupId: "summer" },
      { ...base, id: "office-front", label: "通勤正面", outfitGroupId: "office" },
    ],
  });
  render(<DigitalAssetCodexDialog asset={grouped} onClose={() => {}} onSent={() => {}} open outfits={[]} poses={[poseAssetFixture()]} returnFocusRef={createRef<HTMLElement>()} />);
  assert.equal(screen.queryByRole("checkbox"), null);
  await user.click(screen.getByRole("combobox", { name: "生成穿搭套组" }));
  await user.click(screen.getByRole("option", { name: "夏日 · 2 张" }));
  assert.equal((screen.getByRole("checkbox", { name: "选择固定穿搭夏日正面" }) as HTMLInputElement).checked, true);
  await user.click(screen.getByRole("checkbox", { name: "选择固定穿搭夏日背面" }));
  assert.ok(screen.getByText("已选择 2 / 2 张"));
  await user.click(screen.getByRole("combobox", { name: "生成穿搭套组" }));
  await user.click(screen.getByRole("option", { name: "通勤 · 1 张" }));
  assert.equal(screen.queryByRole("checkbox", { name: "选择固定穿搭夏日正面" }), null);
  assert.equal((screen.getByRole("checkbox", { name: "选择固定穿搭通勤正面" }) as HTMLInputElement).checked, true);
  await user.type(screen.getByRole("textbox", { name: "场景" }), "办公室");
  await user.type(screen.getByRole("textbox", { name: "构图与景别" }), "全身");
  await user.type(screen.getByRole("textbox", { name: "视觉风格" }), "写实");
  await user.click(screen.getByRole("button", { name: "放入当前对话输入框" }));
  await waitFor(() => assert.equal(bodies.length, 1));
  assert.deepEqual(bodies[0].images, [{ type: "digital-asset-reference", assetId: grouped.id, referenceId: "office-front" }]);
  assert.ok(bodies[0].message.includes("【本次穿搭】通勤"));
});

test("ungrouped legacy images cannot be combined as if they were one outfit", async () => {
  const user = userEvent.setup();
  const first = character.references[1];
  render(<DigitalAssetCodexDialog asset={digitalAssetFixture({ references: [first, { ...first, id: "other", label: "白色裙装" }] })} onClose={() => {}} onSent={() => {}} open outfits={[]} poses={[poseAssetFixture()]} returnFocusRef={createRef<HTMLElement>()} />);
  await user.click(screen.getByRole("checkbox", { name: "选择固定穿搭黑色西装" }));
  await user.click(screen.getByRole("checkbox", { name: "选择固定穿搭白色裙装" }));
  assert.equal((screen.getByRole("checkbox", { name: "选择固定穿搭白色裙装" }) as HTMLInputElement).checked, false);
  assert.ok(screen.getByText("已选择 1 / 1 张"));
});
