import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createJsonRepository } from "./json-repository";
import { promptGroups, type PromptCombination, type PromptCombinationInput, type PromptBlock } from "./prompt-vocabulary";
export class PromptCombinationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function readText(value: unknown, label: string, max: number, required = true) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new PromptCombinationError(`${label}${required ? "不能为空，且" : ""}不得超过 ${max} 字`);
  return value.trim();
}
export function validatePromptCombination(value: unknown): PromptCombinationInput {
  if (!record(value) || !record(value.selections)) throw new PromptCombinationError("组合数据格式无效");
  const selections: PromptCombinationInput["selections"] = {};
  for (const [key, ids] of Object.entries(value.selections)) {
    const group = promptGroups.find((item) => item.id === key);
    if (!group || !Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !group.options.some((option) => option.id === id)) || new Set(ids).size !== ids.length || (!group.multiple && ids.length > 1)) throw new PromptCombinationError("选词包含无效或互斥选项，请重新选择");
    if (ids.length) selections[key] = [...ids];
  }
  let blocks: PromptBlock[] | undefined;
  if (value.blocks !== undefined) {
    if (!Array.isArray(value.blocks) || value.blocks.length > 40) throw new PromptCombinationError("组合片段不得超过 40 个");
    const blockIds = new Set<string>();
    blocks = value.blocks.map((block) => {
      if (!record(block) || typeof block.enabled !== "boolean") throw new PromptCombinationError("片段格式无效");
      const id = readText(block.id, "片段 ID", 100);
      if (blockIds.has(id)) throw new PromptCombinationError("片段 ID 重复");
      blockIds.add(id);
      return { id, name: readText(block.name, "片段名称", 80), text: readText(block.text, "片段正文", 12000, false), target: readText(block.target, "片段归属", 80, false), enabled: block.enabled, ...(block.sourceId === undefined ? {} : { sourceId: readText(block.sourceId, "来源 ID", 100) }) };
    });
  }
  return { name: readText(value.name, "组合名称", 80), custom: readText(value.custom, "补充描述", 6000, false), text: readText(value.text, "提示词正文", 12000), selections, ...(blocks === undefined ? {} : { blocks }) };
}
function repository(storagePath = process.env.YINGZAO_PROMPT_COMBINATIONS_PATH || join(process.cwd(), "data", "prompt-combinations.json")) {
  return createJsonRepository<{ combinations: PromptCombination[] }>({
    storagePath, schemaVersion: 1, defaultValue: () => ({ combinations: [] }), persistDefaultOnRead: false,
    validate(value) {
      if (!record(value) || !Array.isArray(value.combinations)) throw new Error("提示词组合资料库格式无效");
      const ids = new Set<string>();
      const combinations = value.combinations.map((entry) => {
        if (!record(entry) || typeof entry.id !== "string" || !entry.id || ids.has(entry.id) || !Number.isInteger(entry.revision) || Number(entry.revision) < 1 || typeof entry.createdAt !== "string" || typeof entry.updatedAt !== "string" || !Number.isFinite(Date.parse(entry.createdAt)) || !Number.isFinite(Date.parse(entry.updatedAt))) throw new Error("提示词组合记录格式无效");
        ids.add(entry.id);
        return { ...validatePromptCombination(entry), id: entry.id, revision: Number(entry.revision), createdAt: entry.createdAt, updatedAt: entry.updatedAt };
      });
      return { combinations };
    },
  });
}
export async function listPromptCombinations(storagePath?: string) { return (await repository(storagePath).read()).combinations; }
export async function getPromptCombination(id: string, storagePath?: string) {
  const item = (await listPromptCombinations(storagePath)).find((item) => item.id === id);
  if (!item) throw new PromptCombinationError("这个组合不存在或已被删除", 404);
  return item;
}
export async function savePromptCombination(input: unknown, options: { id?: string; revision?: number; storagePath?: string } = {}) {
  const data = validatePromptCombination(input);
  return repository(options.storagePath).update((current) => {
    const existing = options.id ? current.combinations.find((item) => item.id === options.id) : undefined;
    if (options.id && !existing) throw new PromptCombinationError("这个组合已被删除，请另存为新组合", 404);
    if (existing && options.revision !== existing.revision) throw new PromptCombinationError("组合已在其他页面更新，请重新载入或另存为新组合", 409);
    if (current.combinations.some((item) => item.id !== existing?.id && item.name === data.name)) throw new PromptCombinationError("已有同名组合，请更换名称", 409);
    const now = new Date().toISOString();
    const saved: PromptCombination = { ...data, id: existing?.id ?? randomUUID(), revision: (existing?.revision ?? 0) + 1, createdAt: existing?.createdAt ?? now, updatedAt: now };
    return { value: { combinations: existing ? current.combinations.map((item) => item.id === saved.id ? saved : item) : [...current.combinations, saved] }, result: saved };
  });
}
export async function deletePromptCombination(id: string, revision: number, storagePath?: string) {
  return repository(storagePath).update((current) => {
    const existing = current.combinations.find((item) => item.id === id);
    if (!existing) throw new PromptCombinationError("组合不存在", 404);
    if (revision !== existing.revision) throw new PromptCombinationError("组合已更新，请重新载入后再删除", 409);
    return { value: { combinations: current.combinations.filter((item) => item.id !== id) }, result: undefined };
  });
}
