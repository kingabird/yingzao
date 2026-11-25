import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DigitalAssetProfileDialog from "@/app/digital-assets/digital-asset-profile-dialog";
import { digitalAssetFixture } from "./test-support/digital-asset-fixtures";
import type { DigitalAssetInput } from "./digital-assets";

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

test("profile editor can select clothing, display its fields and save its type", async () => {
  const asset = digitalAssetFixture({ references: [] });
  const requests: DigitalAssetInput[] = [];
  globalThis.fetch = async (_url, init) => {
    const input = JSON.parse(String(init?.body));
    requests.push(input);
    return Response.json({ ...asset, ...input });
  };
  const user = userEvent.setup();
  render(<DigitalAssetProfileDialog asset={asset} onClose={() => {}} onSaved={() => {}} returnFocusRef={createRef<HTMLElement>()} />);
  await user.click(screen.getByRole("combobox", { name: "资产类型" }));
  await user.click(screen.getByRole("option", { name: "服饰" }));
  assert.ok(screen.getByRole("group", { name: "服饰档案" }));
  await user.type(screen.getByRole("textbox", { name: "服装构成" }), "白衬衫与米色短裙");
  await user.click(screen.getByRole("button", { name: "保存档案" }));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].kind, "outfit");
  assert.equal(requests[0].profile?.components, "白衬衫与米色短裙");
});

test("editing existing clothing shows its selected type and preserves its profile", async () => {
  const user = userEvent.setup();
  render(<DigitalAssetProfileDialog asset={digitalAssetFixture({ kind: "outfit", profile: { components: "白衬衫" } })} onClose={() => {}} onSaved={() => {}} returnFocusRef={createRef<HTMLElement>()} />);
  const selector = screen.getByRole("combobox", { name: "资产类型" });
  assert.match(selector.textContent || "", /服饰/);
  await user.keyboard("{Escape}");
  assert.ok(screen.getByRole("dialog"));
  await user.click(selector);
  assert.equal(screen.getByRole("option", { name: /服饰/, selected: true }).getAttribute("aria-selected"), "true");
  await user.keyboard("{Escape}");
  assert.equal(screen.queryByRole("listbox"), null);
  assert.ok(screen.getByRole("dialog"));
  assert.equal((screen.getByRole("textbox", { name: "服装构成" }) as HTMLTextAreaElement).value, "白衬衫");
});

test("a conflict sends the editor's base revision and leaves the unsaved draft open", async () => {
  const asset = digitalAssetFixture();
  let closed = false;
  let saved = false;
  globalThis.fetch = async (_url, init) => {
    assert.equal(JSON.parse(String(init?.body)).expectedRevision, asset.revision);
    return Response.json({ error: "资料已更新，请保留修改后重新打开" }, { status: 409 });
  };
  const user = userEvent.setup();
  render(<DigitalAssetProfileDialog asset={asset} onClose={() => { closed = true; }} onSaved={() => { saved = true; }} returnFocusRef={createRef<HTMLElement>()} />);
  const name = screen.getByRole("textbox", { name: "名称" });
  await user.clear(name);
  await user.type(name, "我的未保存修改");
  await user.click(screen.getByRole("button", { name: "保存档案" }));
  assert.ok(await screen.findByText("资料已更新，请保留修改后重新打开"));
  assert.equal((name as HTMLInputElement).value, "我的未保存修改");
  assert.equal(closed || saved, false);
});
