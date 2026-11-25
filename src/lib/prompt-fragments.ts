import { randomUUID } from "node:crypto";
import { promptSections } from "./prompt-vocabulary";
import { join } from "node:path";
import { createJsonRepository } from "./json-repository";
import { builtinPromptFragments, type PromptFragment } from "./prompt-reference-guidance";

type Override = Pick<PromptFragment, "id" | "name" | "text" | "revision"> & { section?: string };
const customIdPattern = /^user:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export class PromptFragmentError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
function validate(value: unknown): Override {
  if (!value || typeof value !== "object") throw new PromptFragmentError("片段数据无效");
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || (!builtinPromptFragments.some(fragment => fragment.id === item.id) && !customIdPattern.test(item.id))) throw new PromptFragmentError("常用片段不存在", 404);
  if (typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 80) throw new PromptFragmentError("请填写 1–80 字的片段名称");
  if (typeof item.text !== "string" || !item.text.trim() || item.text.trim().length > 12000) throw new PromptFragmentError("请填写 1–12000 字的片段正文");
  if (!Number.isSafeInteger(item.revision) || (item.revision as number) < 0) throw new PromptFragmentError("片段版本无效，请刷新后重试");
  const custom = customIdPattern.test(item.id);
  if (custom && (typeof item.section !== "string" || !promptSections.includes(item.section))) throw new PromptFragmentError("请选择有效的片段分类");
  return { id: item.id, name: item.name.trim(), text: item.text.trim(), revision: item.revision as number, ...(custom ? { section: item.section as string } : {}) };
}
function repository() {
  return createJsonRepository<{ fragments: Override[] }>({
    storagePath: process.env.YINGZAO_PROMPT_FRAGMENTS_PATH ?? join(process.cwd(), "data", "prompt-fragment-overrides.json"),
    schemaVersion: 1, defaultValue: () => ({ fragments: [] }), persistDefaultOnRead: false,
    validate(value) {
      if (!value || typeof value !== "object" || !Array.isArray((value as { fragments?: unknown }).fragments)) throw new Error("常用片段库格式无效");
      const items = (value as { fragments: unknown[] }).fragments.map(validate);
      if (new Set(items.map(item => item.id)).size !== items.length) throw new Error("常用片段 ID 重复");
      return { fragments: items };
    },
  });
}
function effectiveFragments(overrides: Override[]): PromptFragment[] {
  return [
    ...builtinPromptFragments.map(item => ({ ...item, revision: 0, ...overrides.find(override => override.id === item.id) })),
    ...overrides.filter(item => customIdPattern.test(item.id)).map(item => ({ ...item, section: item.section! })),
  ];
}
export async function listPromptFragments(): Promise<PromptFragment[]> {
  return effectiveFragments((await repository().read()).fragments);
}
function assertUniqueName(current: Override[], input: Override) {
  if (effectiveFragments(current).some(item => item.id !== input.id && item.name === input.name)) throw new PromptFragmentError("已有同名常用片段，请换一个名称", 409);
}
export async function createPromptFragment(value: unknown): Promise<PromptFragment> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new PromptFragmentError("片段数据无效");
  const input = validate({ ...value, id: `user:${randomUUID()}`, revision: 1 });
  return repository().update(current => {
    assertUniqueName(current.fragments, input);
    return { value: { fragments: [...current.fragments, input] }, result: { ...input, section: input.section! } };
  });
}
export async function savePromptFragment(value: unknown): Promise<PromptFragment> {
  const input = validate(value);
  return repository().update(current => {
    const existing = current.fragments.find(item => item.id === input.id);
    if (customIdPattern.test(input.id)) {
      if (!existing) throw new PromptFragmentError("常用片段不存在", 404);
      assertUniqueName(current.fragments, input);
    }
    if ((existing?.revision ?? 0) !== input.revision) throw new PromptFragmentError("此片段已在其他页面修改。请保留当前文字，取消后重新打开编辑以获取最新版。", 409);
    const saved = { ...input, revision: input.revision + 1 };
    return {
      value: { fragments: [...current.fragments.filter(item => item.id !== input.id), saved] },
      result: { ...builtinPromptFragments.find(item => item.id === input.id), ...saved, section: saved.section ?? builtinPromptFragments.find(item => item.id === input.id)!.section },
    };
  });
}
