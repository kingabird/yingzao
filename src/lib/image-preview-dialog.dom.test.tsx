import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImagePreviewDialog from "@/app/components/image-preview-dialog";

afterEach(cleanup);

const items = [
  { id: "one", src: "/one.png", alt: "第一张" },
  { id: "two", src: "/two.png", alt: "第二张" },
];

test("image preview navigates and zooms through visible controls and keyboard shortcuts", async () => {
  const selections: string[] = [];
  const user = userEvent.setup();

  render(
    <ImagePreviewDialog
      onActiveChange={(id) => { selections.push(id); }}
      onClose={() => {}}
      preview={{ activeId: "one", items }}
    />,
  );

  assert.ok(screen.getByRole("dialog", { name: "放大查看图片" }));
  assert.equal(screen.getByRole("status").textContent, "100%");

  await user.click(screen.getByRole("button", { name: "查看下一张图片" }));
  assert.deepEqual(selections, ["two"]);

  await user.click(screen.getByRole("button", { name: "放大图片" }));
  assert.equal(screen.getByRole("status").textContent, "125%");

  await user.keyboard("{ArrowLeft}");
  assert.deepEqual(selections, ["two", "one"]);
});

test("single-image preview omits navigation and closes from the keyboard", async () => {
  let closed = 0;
  const user = userEvent.setup();

  render(
    <ImagePreviewDialog
      onClose={() => { closed += 1; }}
      preview={{ activeId: "one", items: items.slice(0, 1) }}
    />,
  );

  assert.equal(screen.queryByRole("button", { name: "查看上一张图片" }), null);
  assert.equal(screen.queryByRole("button", { name: "查看下一张图片" }), null);

  await user.keyboard("{Escape}");
  assert.equal(closed, 1);
});
