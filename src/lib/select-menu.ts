export type SelectMenuKeyboardState = {
  activeIndex: number;
  open: boolean;
};

export type SelectMenuKeyboardResult = SelectMenuKeyboardState & {
  close: boolean;
  select: boolean;
};

function unchanged(state: SelectMenuKeyboardState): SelectMenuKeyboardResult {
  return { ...state, close: false, select: false };
}

export function reduceSelectMenuKeyboard(state: SelectMenuKeyboardState, key: string, optionCount: number): SelectMenuKeyboardResult {
  if (!optionCount) return unchanged({ activeIndex: 0, open: false });

  const activeIndex = Math.min(Math.max(state.activeIndex, 0), optionCount - 1);
  if (key === "Enter" || key === " ") {
    return state.open
      ? { activeIndex, close: true, open: false, select: true }
      : { activeIndex, close: false, open: true, select: false };
  }
  if (key === "Escape" || key === "Tab") return { activeIndex, close: state.open, open: false, select: false };
  if (key === "Home") return { activeIndex: 0, close: false, open: true, select: false };
  if (key === "End") return { activeIndex: optionCount - 1, close: false, open: true, select: false };
  if (key === "ArrowDown") return state.open
    ? { activeIndex: (activeIndex + 1) % optionCount, close: false, open: true, select: false }
    : { activeIndex, close: false, open: true, select: false };
  if (key === "ArrowUp") return state.open
    ? { activeIndex: (activeIndex - 1 + optionCount) % optionCount, close: false, open: true, select: false }
    : { activeIndex, close: false, open: true, select: false };
  return unchanged({ activeIndex, open: state.open });
}
