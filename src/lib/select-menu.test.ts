import assert from "node:assert/strict";
import test from "node:test";

type SelectMenuModule = {
  reduceSelectMenuKeyboard?: (state: { activeIndex: number; open: boolean }, key: string, optionCount: number) => {
    activeIndex: number;
    close: boolean;
    open: boolean;
    select: boolean;
  };
};

async function loadSelectMenu(): Promise<SelectMenuModule> {
  try {
    return await import("./select-menu") as SelectMenuModule;
  } catch {
    return {};
  }
}

test("listbox keyboard actions open, navigate, select, and close without wrapping state outside its options", async () => {
  const { reduceSelectMenuKeyboard } = await loadSelectMenu();
  assert.equal(typeof reduceSelectMenuKeyboard, "function");

  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: false, activeIndex: 1 }, "ArrowDown", 3), {
    activeIndex: 1,
    close: false,
    open: true,
    select: false,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 2 }, "ArrowDown", 3), {
    activeIndex: 0,
    close: false,
    open: true,
    select: false,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 0 }, "ArrowUp", 3), {
    activeIndex: 2,
    close: false,
    open: true,
    select: false,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 1 }, "Home", 3), {
    activeIndex: 0,
    close: false,
    open: true,
    select: false,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 1 }, "End", 3), {
    activeIndex: 2,
    close: false,
    open: true,
    select: false,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 1 }, "Enter", 3), {
    activeIndex: 1,
    close: true,
    open: false,
    select: true,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 1 }, " ", 3), {
    activeIndex: 1,
    close: true,
    open: false,
    select: true,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 1 }, "Tab", 3), {
    activeIndex: 1,
    close: true,
    open: false,
    select: false,
  });
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: true, activeIndex: 1 }, "Escape", 3), {
    activeIndex: 1,
    close: true,
    open: false,
    select: false,
  });
});

test("listbox keyboard actions keep an empty listbox closed", async () => {
  const { reduceSelectMenuKeyboard } = await loadSelectMenu();
  assert.equal(typeof reduceSelectMenuKeyboard, "function");
  assert.deepEqual(reduceSelectMenuKeyboard?.({ open: false, activeIndex: 0 }, "ArrowDown", 0), {
    activeIndex: 0,
    close: false,
    open: false,
    select: false,
  });
});
