import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmationDialog from "@/app/components/confirmation-dialog";

afterEach(cleanup);

test("confirmation dialog exposes its warning and runs the selected action", async () => {
  let confirmed = 0;
  const user = userEvent.setup();

  render(
    <ConfirmationDialog
      confirmLabel="确认删除"
      description="删除后无法恢复"
      onCancel={() => {}}
      onConfirm={() => { confirmed += 1; }}
      open
      title="删除图片"
    />,
  );

  const dialog = screen.getByRole("alertdialog", { name: "删除图片" });
  assert.equal(dialog.getAttribute("aria-describedby"), screen.getByText("删除后无法恢复").id);

  await user.click(screen.getByRole("button", { name: "确认删除" }));
  assert.equal(confirmed, 1);
});

test("pending confirmation cannot be cancelled by buttons, Escape, or its backdrop", async () => {
  let cancelled = 0;
  const user = userEvent.setup();

  render(
    <ConfirmationDialog
      confirmLabel="保存"
      description="正在保存修改"
      mode="neutral"
      onCancel={() => { cancelled += 1; }}
      onConfirm={() => {}}
      open
      pending
      pendingLabel="保存中…"
      title="保存档案"
    />,
  );

  assert.equal(screen.getByRole("button", { name: "取消" }).hasAttribute("disabled"), true);
  assert.equal(screen.getByRole("button", { name: "保存中…" }).hasAttribute("disabled"), true);
  assert.ok(screen.getByText("CONFIRM ACTION"));

  await user.click(screen.getByRole("button", { name: "取消" }));
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.mouseDown(screen.getByRole("alertdialog").parentElement as HTMLElement);
  assert.equal(cancelled, 0);
});
