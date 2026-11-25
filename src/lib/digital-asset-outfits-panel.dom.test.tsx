import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { useState } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DigitalAssetOutfitsPanel from "@/app/digital-assets/digital-asset-outfits-panel";
import DigitalAssetReferenceGrid from "@/app/digital-assets/digital-asset-reference-grid";
import { digitalAssetFixture } from "./test-support/digital-asset-fixtures";

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });
const initial = digitalAssetFixture({ references: ["正面", "背面"].map((label, index) => ({ id: `ref-${index}`, label, role: "outfit", fileName: `${index}.png`, mimeType: "image/png", byteSize: 10, createdAt: "2026-09-09" })) });
function Gallery() {
  const [asset, setAsset] = useState(initial);
  return <DigitalAssetOutfitsPanel actions={{ onPreview() {}, onDelete() {}, onCategoryChange() {}, savingId: "", deleting: false }} asset={asset} outfits={[]} onSaved={setAsset} onUpload={() => {}} />;
}

test("batch grouping creates one set, displays its images and allows selecting a new cover", async () => {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)); calls.push({ method: init!.method!, body });
    return Response.json({ ...initial, outfitGroups: [{ id: "summer", name: body.name, coverReferenceId: body.coverReferenceId || "ref-0" }], references: initial.references.map((ref) => ({ ...ref, outfitGroupId: "summer" })) });
  };
  const user = userEvent.setup();
  render(<Gallery />);
  await user.click(screen.getByRole("button", { name: "查看待分组2张" }));
  await user.click(screen.getByRole("button", { name: "批量归组" }));
  await user.click(screen.getByRole("checkbox", { name: "选择归组图片正面" }));
  await user.click(screen.getByRole("checkbox", { name: "选择归组图片背面" }));
  assert.ok(screen.getByText("已选择 2 / 2 张"));
  await user.click(screen.getByRole("button", { name: "加入穿搭" }));
  await waitFor(() => assert.equal(document.activeElement === screen.getByRole("textbox", { name: "穿搭名称" }), true));
  await user.type(screen.getByRole("textbox", { name: "穿搭名称" }), "棕白夏日");
  await user.click(screen.getByRole("button", { name: "确认归组" }));
  await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
  assert.deepEqual(calls[0], { method: "POST", body: { name: "棕白夏日", sourceAssetId: "", referenceIds: ["ref-0", "ref-1"] } });
  assert.ok(screen.getByRole("button", { name: "设为穿搭主图背面" }));
  await user.click(screen.getByRole("button", { name: "设为穿搭主图背面" }));
  await waitFor(() => assert.equal(calls.length, 2));
  assert.equal(calls[1].body.coverReferenceId, "ref-1");
  await user.click(screen.getByRole("button", { name: "返回全部穿搭" }));
  assert.ok(screen.getByRole("button", { name: "查看穿搭棕白夏日" }));
  assert.equal(screen.queryByRole("button", { name: "查看待分组2张" }), null);
});

test("group save failure retains the draft; Escape preserves it and explicit cancel does not write", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ error: "已有同名穿搭" }, { status: 400 }); };
  const user = userEvent.setup();
  render(<Gallery />);
  await user.click(screen.getByRole("button", { name: "批量归组" }));
  await user.click(screen.getByRole("checkbox", { name: "选择归组图片正面" }));
  await user.click(screen.getByRole("button", { name: "加入穿搭" }));
  await waitFor(() => assert.equal(document.activeElement === screen.getByRole("textbox", { name: "穿搭名称" }), true));
  await user.type(screen.getByRole("textbox", { name: "穿搭名称" }), "重复名称");
  await user.click(screen.getByRole("button", { name: "确认归组" }));
  assert.ok(screen.getByRole("alert").textContent?.includes("已有同名穿搭"));
  assert.equal((screen.getByRole("textbox", { name: "穿搭名称" }) as HTMLInputElement).value, "重复名称");
  await user.keyboard("{Escape}");
  assert.ok(screen.getByRole("dialog"));
  assert.equal((screen.getByRole("textbox", { name: "穿搭名称" }) as HTMLInputElement).value, "重复名称");
  await user.click(screen.getByRole("button", { name: "取消" }));
  await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
  assert.ok(screen.getByText("已选择 1 / 2 张"));
  assert.equal(calls, 1);
});

test("opening an image previews only the currently displayed outfit group", async () => {
  const calls: string[][] = [];
  const user = userEvent.setup();
  render(<DigitalAssetReferenceGrid asset={initial} references={[initial.references[1]]} outfits={[]} actions={{ onPreview: (_id, _trigger, ids) => calls.push(ids), onDelete() {}, onCategoryChange() {}, savingId: "", deleting: false }} />);
  await user.click(screen.getByRole("button", { name: "放大查看背面" }));
  assert.deepEqual(calls, [["ref-1"]]);
});
