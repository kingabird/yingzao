import { composePromptDescription, composeLegacyPromptDescription, promptGroups, type PromptCombinationInput, type PromptBlock, type PromptSelections } from "./prompt-vocabulary";
export const composerDraftKey = "yingzao:prompt-composer:draft:v2";
export const handoffPrefix = "yingzao:prompt-composer:handoff:";
export const emptyCombination = (): PromptCombinationInput => ({ name: "", selections: {}, custom: "", text: "", blocks: [] });
export function composeCombination(input: Pick<PromptCombinationInput, "selections" | "custom" | "blocks">, describe = composePromptDescription) {
  return [describe(input.selections, input.custom), ...(input.blocks ?? []).filter(block => block.enabled && block.text.trim()).map(block => block.target.trim() ? `${block.target.trim()}：\n${block.text.trim()}` : block.text.trim())].filter(Boolean).join("\n\n");
}
export function updateCombination(input: PromptCombinationInput, patch: Partial<PromptCombinationInput>): PromptCombinationInput {
  const next = { ...input, ...patch };
  return { ...next, text: composeCombination(next) };
}
// Old manually edited snapshots are kept intact in an editable block; no file migration.
export function loadCombination(input: PromptCombinationInput): PromptCombinationInput {
  const text = composeCombination(input);
  if (text !== input.text && composeCombination(input, composeLegacyPromptDescription) !== input.text) return { name: input.name, selections: {}, custom: "", text: input.text, blocks: [{ id: "legacy-snapshot", name: "已保存正文", text: input.text, enabled: true, target: "" }] };
  return { name: input.name, selections: Object.fromEntries(Object.entries(input.selections).map(([id, options]) => [id, [...options]])), custom: input.custom, text, blocks: (input.blocks ?? []).map(block => ({ ...block })) };
}
// Save only recognized selected vocabulary, never the surrounding workspace text.
export function selectionFragment(name: string, selections: PromptSelections): PromptCombinationInput {
  const picked: PromptSelections = {};
  for (const group of promptGroups) {
    const ids = group.options.filter(option => selections[group.id]?.includes(option.id)).map(option => option.id);
    if (ids.length) picked[group.id] = ids;
  }
  return updateCombination(emptyCombination(), { name: name.trim(), selections: picked });
}
export function moveBlock(blocks: PromptBlock[], id: string, direction: -1 | 1) {
  const index = blocks.findIndex(block => block.id === id);
  if (index < 0 || index + direction < 0 || index + direction >= blocks.length) return blocks;
  const next = [...blocks];
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
}
export { selectionWarnings } from "./prompt-selection-warnings";
export function parseHandoff(raw: string | null): { name: string; text: string } {
  if (!raw) throw new Error("临时提示词已失效，请返回组合页重新带入");
  const value = JSON.parse(raw);
  if (!value || typeof value.name !== "string" || typeof value.text !== "string" || !value.text.trim() || value.text.length > 12000) throw new Error("临时提示词格式无效，请重新带入");
  return { name: value.name.slice(0, 80) || "未命名组合", text: value.text };
}
