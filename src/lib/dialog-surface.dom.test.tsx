import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRef, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DialogSurface from "@/app/components/dialog-surface";
import ImagePreviewDialog from "@/app/components/image-preview-dialog";

afterEach(cleanup);

test("dialog traps keyboard focus and restores it to its opener after closing", async () => {
  const openerRef = createRef<HTMLButtonElement>();

  function Harness() {
    const [open, setOpen] = useState(true);
    return <>
      <button ref={openerRef} type="button">打开弹窗</button>
      <DialogSurface labelledBy="dialog-title" onRequestClose={() => setOpen(false)} open={open} returnFocusRef={openerRef}>
        <h2 id="dialog-title">编辑资料</h2>
        <button data-dialog-initial-focus type="button">第一项</button>
        <button type="button">最后一项</button>
        <button onClick={() => setOpen(false)} type="button">关闭</button>
      </DialogSurface>
    </>;
  }

  render(<Harness />);
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  assert.equal(document.activeElement, screen.getByRole("button", { name: "第一项" }));

  screen.getByRole("button", { name: "关闭" }).focus();
  fireEvent.keyDown(document, { key: "Tab" });
  assert.equal(document.activeElement, screen.getByRole("button", { name: "第一项" }));

  fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
  assert.equal(document.activeElement, screen.getByRole("button", { name: "关闭" }));

  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  assert.equal(document.activeElement, openerRef.current);
  assert.equal(screen.queryByRole("dialog", { name: "编辑资料" }), null);
});

test("editing dialogs preserve their draft after Escape and outside clicks, then close on save", () => {
  let implicitCloses = 0;
  let saved = "";
  function Harness() {
    const [open, setOpen] = useState(true);
    const [draft, setDraft] = useState("");
    return <DialogSurface labelledBy="edit-title" onRequestClose={() => { implicitCloses += 1; setOpen(false); }} open={open}>
      <h2 id="edit-title">编辑资料</h2>
      <form onSubmit={(event) => { event.preventDefault(); saved = draft; setOpen(false); }}>
        <input aria-label="名称" onChange={(event) => setDraft(event.target.value)} value={draft} />
        <button type="submit">保存</button>
      </form>
    </DialogSurface>;
  }
  render(<Harness />);
  const input = screen.getByRole("textbox", { name: "名称" }) as HTMLInputElement;
  fireEvent.change(input, { target: { value: "尚未保存的修改" } });
  fireEvent.keyDown(input, { key: "Escape" });
  const dialog = screen.getByRole("dialog", { name: "编辑资料" });
  const backdrop = dialog.parentElement as HTMLElement;
  fireEvent.pointerDown(backdrop);
  fireEvent.mouseDown(backdrop);
  fireEvent.click(backdrop);
  fireEvent.mouseDown(dialog);
  assert.equal(implicitCloses, 0);
  assert.ok(screen.getByRole("dialog", { name: "编辑资料" }));
  assert.equal(input.value, "尚未保存的修改");
  fireEvent.click(screen.getByRole("button", { name: "保存" }));
  assert.equal(saved, "尚未保存的修改");
  assert.equal(screen.queryByRole("dialog"), null);
});

test("read-only dialogs can opt in to Escape and backdrop dismissal", () => {
  let closed = 0;
  render(<DialogSurface dismissible labelledBy="viewer-title" onRequestClose={() => { closed += 1; }} open>
    <h2 id="viewer-title">查看资料</h2>
  </DialogSurface>);
  const dialog = screen.getByRole("dialog");
  fireEvent.mouseDown(dialog);
  assert.equal(closed, 0);
  fireEvent.keyDown(document, { key: "Escape" });
  assert.equal(closed, 1);
  fireEvent.mouseDown(dialog.parentElement as HTMLElement);
  assert.equal(closed, 2);
});

test("closing a nested image preview leaves the editor and its draft open", async () => {
  function Harness() {
    const [previewOpen, setPreviewOpen] = useState(false);
    const [open, setOpen] = useState(true);
    return <>
      <DialogSurface labelledBy="parent-title" onRequestClose={() => setOpen(false)} open={open}>
        <h2 id="parent-title">编辑资料</h2>
        <input aria-label="名称" defaultValue="未保存" />
        <button onClick={() => setPreviewOpen(true)} type="button">预览图片</button>
        <button onClick={() => setOpen(false)} type="button">取消</button>
      </DialogSurface>
      <ImagePreviewDialog onClose={() => setPreviewOpen(false)} preview={previewOpen ? { activeId: "one", items: [{ id: "one", src: "/one.png", alt: "预览" }] } : null} />
    </>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "预览图片" }));
  assert.ok(screen.getByRole("dialog", { name: "放大查看图片" }));
  fireEvent.keyDown(document, { key: "Escape" });
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  assert.equal(screen.queryByRole("dialog", { name: "放大查看图片" }), null);
  fireEvent.keyDown(document, { key: "Escape" });
  assert.ok(screen.getByRole("dialog", { name: "编辑资料" }));
  assert.equal((screen.getByRole("textbox", { name: "名称" }) as HTMLInputElement).value, "未保存");
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  assert.equal(screen.queryByRole("dialog"), null);
});
