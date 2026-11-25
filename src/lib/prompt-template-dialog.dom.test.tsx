import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRef, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PromptTemplateDialog from "@/app/prompts/prompt-template-dialog";
import type { PromptInput } from "./prompts";

afterEach(cleanup);

test("switching and closing templates preserves independent drafts; applying creates only a draft", () => {
  const applied: PromptInput[] = [];
  function Harness() {
    const [open, setOpen] = useState(true);
    const trigger = createRef<HTMLButtonElement>();
    return <><button ref={trigger} onClick={() => setOpen(true)}>打开模板</button><PromptTemplateDialog open={open} onClose={() => setOpen(false)} returnFocusRef={trigger} onApply={(draft) => { applied.push(draft); setOpen(false); }} /></>;
  }
  render(<Harness />);
  const apply = screen.getByRole("button", { name: "带入编辑器" }) as HTMLButtonElement;
  assert.equal(apply.disabled, true);
  fireEvent.change(screen.getByLabelText("主体与画面目标（必填）"), { target: { value: "白色陶瓷杯" } });
  assert.equal(apply.disabled, false);
  fireEvent.click(screen.getByRole("button", { name: /人物写真/ }));
  fireEvent.change(screen.getByLabelText("人物与身份（必填）"), { target: { value: "指定参考人物" } });
  fireEvent.click(screen.getByRole("button", { name: /通用生图/ }));
  assert.equal((screen.getByLabelText("主体与画面目标（必填）") as HTMLTextAreaElement).value, "白色陶瓷杯");
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.mouseDown(screen.getByRole("dialog").parentElement!);
  assert.ok(screen.getByRole("dialog"));
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  assert.equal(screen.queryByRole("dialog"), null);
  assert.equal(applied.length, 0);
  fireEvent.click(screen.getByRole("button", { name: "打开模板" }));
  assert.equal((screen.getByLabelText("主体与画面目标（必填）") as HTMLTextAreaElement).value, "白色陶瓷杯");
  fireEvent.click(screen.getByRole("button", { name: "带入编辑器" }));
  assert.equal(applied.length, 1);
  assert.match(applied[0].positive ?? "", /白色陶瓷杯/);
  assert.doesNotMatch(applied[0].positive ?? "", /指定参考人物/);
  assert.equal(screen.queryByRole("dialog"), null);
});
