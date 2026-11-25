import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRef, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DigitalAssetLinkDialog from "@/app/digital-assets/digital-asset-link-dialog";
import type { DigitalAssetTargetType } from "@/lib/digital-assets";
import { digitalAssetFixture } from "@/lib/test-support/digital-asset-fixtures";

afterEach(cleanup);

test("asset link dialog controls the exact reference set included in its submission", async () => {
  let submitted = 0;
  const user = userEvent.setup();

  function Harness() {
    const [linkNote, setLinkNote] = useState("");
    const [linkReferenceIds, setLinkReferenceIds] = useState<string[]>([]);
    const [linkRole, setLinkRole] = useState("");
    const [linkTargetId, setLinkTargetId] = useState("project-1");
    const [linkType, setLinkType] = useState<DigitalAssetTargetType>("project");
    const asset = digitalAssetFixture();
    return <DigitalAssetLinkDialog
      asset={asset}
      linkNote={linkNote}
      linkReferenceIds={linkReferenceIds}
      linkRole={linkRole}
      linkTargetId={linkTargetId}
      linkType={linkType}
      onChangeNote={setLinkNote}
      onChangeRole={setLinkRole}
      onChangeTarget={setLinkTargetId}
      onChangeType={setLinkType}
      onClearReferences={() => setLinkReferenceIds([])}
      onClose={() => {}}
      onSelectAllReferences={() => setLinkReferenceIds(asset.references.map((reference) => reference.id))}
      onSubmit={(event) => { event.preventDefault(); submitted += 1; }}
      onToggleReference={(referenceId) => setLinkReferenceIds((current) => current.includes(referenceId) ? current.filter((id) => id !== referenceId) : [...current, referenceId])}
      open
      returnFocusRef={createRef<HTMLElement>()}
      saving={false}
      targetOptions={[{ id: "project-1", title: "离岛来信" }]}
    />;
  }

  render(<Harness />);
  assert.ok(screen.getByRole("dialog", { name: "添加关联" }));
  assert.equal(screen.getByRole("button", { name: "保存关联（仅文字）" }).hasAttribute("disabled"), false);

  await user.click(screen.getByRole("checkbox", { name: "正面标准照" }));
  assert.ok(screen.getByText("已选择 1 / 2 张"));
  assert.ok(screen.getByRole("button", { name: "保存关联并传入 1 张图" }));

  await user.click(screen.getByRole("button", { name: "全选" }));
  assert.ok(screen.getByText("已选择 2 / 2 张"));
  await user.click(screen.getByRole("button", { name: "清空" }));
  assert.ok(screen.getByText("已选择 0 / 2 张"));

  await user.type(screen.getByPlaceholderText("例如：主角、核心产品、拍摄场景"), "主角");
  await user.click(screen.getByRole("button", { name: "保存关联（仅文字）" }));
  assert.equal(submitted, 1);
});

test("saving asset link dialog blocks Escape and cancel", async () => {
  let closed = 0;
  const user = userEvent.setup();

  render(<DigitalAssetLinkDialog
    asset={digitalAssetFixture()}
    linkNote=""
    linkReferenceIds={[]}
    linkRole=""
    linkTargetId="project-1"
    linkType="project"
    onChangeNote={() => {}}
    onChangeRole={() => {}}
    onChangeTarget={() => {}}
    onChangeType={() => {}}
    onClearReferences={() => {}}
    onClose={() => { closed += 1; }}
    onSelectAllReferences={() => {}}
    onSubmit={(event) => event.preventDefault()}
    onToggleReference={() => {}}
    open
    returnFocusRef={createRef<HTMLElement>()}
    saving
    targetOptions={[{ id: "project-1", title: "离岛来信" }]}
  />);

  await user.click(screen.getByRole("button", { name: "取消" }));
  fireEvent.keyDown(document, { key: "Escape" });
  assert.equal(closed, 0);
  assert.ok(screen.getByRole("button", { name: "保存中…" }).hasAttribute("disabled"));
});
