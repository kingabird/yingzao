import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DigitalAssetReferenceUploadDialog from "@/app/digital-assets/digital-asset-reference-upload-dialog";

afterEach(cleanup);

test("reference upload dialog submits accepted files with their selected metadata", async () => {
  let closed = 0;
  let upload: { names: string[]; label: string; role: string } | null = null;
  const user = userEvent.setup();

  render(<DigitalAssetReferenceUploadDialog
    kind="character"
    onClose={() => { closed += 1; }}
    onUpload={async (files, options) => {
      upload = { names: files.map((file) => file.name), ...options };
      return { success: true };
    }}
    open
    pending={false}
    returnFocusRef={createRef<HTMLElement>()}
  />);

  const file = new File([new Uint8Array([1, 2, 3])], "front.png", { type: "image/png", lastModified: 1 });
  await user.upload(screen.getByLabelText("选择要上传的参考图片"), file);
  assert.ok(screen.getByRole("list", { name: "待上传参考图片" }));
  assert.ok(screen.getByText("front.png"));

  await user.type(screen.getByPlaceholderText("例如：正面标准照"), "正面标准照");
  await user.click(screen.getByRole("combobox", { name: "图片分类" }));
  await user.click(screen.getByRole("option", { name: "身份标准照" }));
  await user.click(screen.getByRole("button", { name: "上传 1 张" }));

  assert.deepEqual(upload, { names: ["front.png"], label: "正面标准照", role: "identity" });
  assert.equal(closed, 1);
});

test("reference upload dialog rejects unsupported files before submission", async () => {
  let uploads = 0;
  const user = userEvent.setup({ applyAccept: false });

  render(<DigitalAssetReferenceUploadDialog
    kind="character"
    onClose={() => {}}
    onUpload={async () => { uploads += 1; return { success: true }; }}
    open
    pending={false}
    returnFocusRef={createRef<HTMLElement>()}
  />);

  await user.upload(screen.getByLabelText("选择要上传的参考图片"), new File(["text"], "notes.txt", { type: "text/plain" }));
  assert.ok(screen.getByRole("alert").textContent?.includes("仅支持不超过 20 MB"));
  assert.equal(screen.getByRole("button", { name: "上传" }).hasAttribute("disabled"), true);
  assert.equal(uploads, 0);
});

test("outfit reference upload exposes outfit-specific image categories", async () => {
  const user = userEvent.setup();
  render(<DigitalAssetReferenceUploadDialog
    kind="outfit"
    onClose={() => {}}
    onUpload={async () => ({ success: true })}
    open
    pending={false}
    returnFocusRef={createRef<HTMLElement>()}
  />);

  await user.click(screen.getByRole("combobox", { name: "图片分类" }));
  assert.ok(screen.getByRole("option", { name: "穿搭主图" }));
  assert.ok(screen.getByRole("option", { name: "上身效果" }));
});

test("character fixed outfit upload can retain its reusable outfit source", async () => {
  let upload: { role: string; sourceAssetId?: string } | null = null;
  const user = userEvent.setup();
  render(<DigitalAssetReferenceUploadDialog
    kind="character"
    outfits={[{ id: "outfit-a", name: "棕白夏日穿搭" }]}
    onClose={() => {}}
    onUpload={async (_files, options) => { upload = options; return { success: true }; }}
    open
    pending={false}
    returnFocusRef={createRef<HTMLElement>()}
  />);

  await user.click(screen.getByRole("combobox", { name: "图片分类" }));
  await user.click(screen.getByRole("option", { name: "固定穿搭" }));
  assert.ok(screen.getByRole("combobox", { name: "来源服饰" }));
  await user.click(screen.getByRole("combobox", { name: "来源服饰" }));
  await user.click(screen.getByRole("option", { name: "棕白夏日穿搭" }));
  await user.upload(screen.getByLabelText("选择要上传的参考图片"), new File(["image"], "confirmed.png", { type: "image/png" }));
  await user.click(screen.getByRole("button", { name: "上传 1 张" }));

  assert.deepEqual(upload, { label: "", role: "outfit", sourceAssetId: "outfit-a" });
});

test("uploading into a group retains only failed files for retry and keeps the destination", async () => {
  const calls: Array<{ names: string[]; outfitGroupId?: string }> = [];
  const user = userEvent.setup();
  render(<DigitalAssetReferenceUploadDialog initialRole="outfit" initialOutfitGroupId="summer" kind="character" outfitGroups={[{ id: "summer", name: "棕白夏日" }]} onClose={() => {}} onUpload={async (files, options) => {
    calls.push({ names: files.map((file) => file.name), outfitGroupId: options.outfitGroupId });
    return calls.length === 1 ? { success: false, error: "第二张失败", uploadedCount: 1, outfitGroupId: "summer" } : { success: true };
  }} open pending={false} returnFocusRef={createRef<HTMLElement>()} />);
  const files = ["front.png", "back.png"].map((name) => new File(["image"], name, { type: "image/png" }));
  await user.upload(screen.getByLabelText("选择要上传的参考图片"), files);
  await user.click(screen.getByRole("button", { name: "上传 2 张" }));
  assert.equal(screen.queryByText("front.png"), null);
  assert.ok(screen.getByText("back.png"));
  await user.click(screen.getByRole("button", { name: "上传 1 张" }));
  assert.deepEqual(calls, [{ names: ["front.png", "back.png"], outfitGroupId: "summer" }, { names: ["back.png"], outfitGroupId: "summer" }]);
});

test("a new group can be named during upload and stale grouping is cleared on category change", async () => {
  const calls: Array<Record<string, unknown>> = [];
  const user = userEvent.setup();
  render(<DigitalAssetReferenceUploadDialog kind="character" initialRole="outfit" onClose={() => {}} onUpload={async (_files, options) => { calls.push(options); return { success: false, error: "模拟失败" }; }} open pending={false} returnFocusRef={createRef<HTMLElement>()} />);
  await user.upload(screen.getByLabelText("选择要上传的参考图片"), new File(["image"], "front.png", { type: "image/png" }));
  await user.click(screen.getByRole("combobox", { name: "上传所属穿搭" }));
  await user.click(screen.getByRole("option", { name: "新建穿搭" }));
  await user.click(screen.getByRole("button", { name: "上传 1 张" }));
  assert.equal(calls.length, 0);
  await user.type(screen.getByRole("textbox", { name: "新穿搭名称" }), "棕白夏日");
  await user.click(screen.getByRole("button", { name: "上传 1 张" }));
  assert.equal(calls[0].newOutfitGroupName, "棕白夏日");
  await user.click(screen.getByRole("combobox", { name: "图片分类" }));
  await user.click(screen.getByRole("option", { name: "身份标准照" }));
  await user.click(screen.getByRole("button", { name: "上传 1 张" }));
  assert.deepEqual(calls[1], { label: "", role: "identity" });
});
