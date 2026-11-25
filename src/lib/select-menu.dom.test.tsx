import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SelectMenu from "@/app/components/select-menu";

afterEach(cleanup);

test("select menu chooses an option with the keyboard and restores focus to its trigger", async () => {
  const user = userEvent.setup();

  function Harness() {
    const [value, setValue] = useState("project");
    return <SelectMenu
      ariaLabel="关联到"
      onChange={setValue}
      options={[
        { value: "project", label: "创意项目" },
        { value: "video-project", label: "视频项目" },
        { value: "prompt", label: "提示词" },
      ]}
      value={value}
    />;
  }

  render(<Harness />);
  const trigger = screen.getByRole("combobox", { name: "关联到" });
  await user.click(trigger);
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.ok(screen.getByRole("listbox", { name: "关联到" }));

  await user.keyboard("{ArrowDown}{Enter}");
  assert.equal(trigger.textContent, "视频项目");
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement, trigger);
});
