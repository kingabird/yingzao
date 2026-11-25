import { createBlankPromptDraft } from "./prompt-client-state";
import type { PromptInput } from "./prompts";

export type TemplateField = { key: string; label: string; placeholder: string; required?: boolean };
export type PromptTemplate = { id: string; name: string; description: string; category: string; fields: TemplateField[] };
export type TemplateValues = Record<string, string>;

const sharedFields: TemplateField[] = [
  { key: "scene", label: "场景与空间", placeholder: "地点、背景，以及主体与环境的距离、接触或遮挡关系" },
  { key: "composition", label: "构图与视角", placeholder: "景别、机位、主体位置、留白与需要完整保留的部分" },
  { key: "light", label: "光线与色彩", placeholder: "光源方向、软硬、主色调和明暗对比" },
  { key: "style", label: "风格与质感", placeholder: "摄影、插画或 3D 风格，以及重点表现的材质细节" },
  { key: "references", label: "参考图分工", placeholder: "如：图1只控制身份，图2只控制服饰；实际图片需另外关联" },
  { key: "fixed", label: "保持不变", placeholder: "系列或修改图中需要保留的身份、造型、场景等" },
  { key: "changes", label: "本次调整", placeholder: "本次只改变哪些内容" },
  { key: "constraints", label: "必要约束", placeholder: "必须满足的要求、准确文字，以及需要避免的问题" },
];

export const promptTemplates: PromptTemplate[] = [
  {
    id: "general", name: "通用生图", description: "从主体、场景和视觉方向开始", category: "未分类",
    fields: [
      { key: "subject", label: "主体与画面目标", placeholder: "画什么？主体的外观、数量与状态是什么？", required: true },
      ...sharedFields,
    ],
  },
  {
    id: "portrait", name: "人物写真", description: "分开描述人物、服饰和自然动作", category: "人物写真",
    fields: [
      { key: "subject", label: "人物与身份", placeholder: "人物外观；有身份参考时，明确保持指定人物一致", required: true },
      { key: "outfit", label: "服饰与造型", placeholder: "衣服、鞋子、配饰、发型及需要保留的细节" },
      { key: "action", label: "动作与表情", placeholder: "先写支撑与重心，再写手部任务、头部方向、视线和表情" },
      ...sharedFields,
    ],
  },
  {
    id: "product", name: "产品展示", description: "明确产品外形、材质和展示重点", category: "产品展示",
    fields: [
      { key: "subject", label: "产品与外观", placeholder: "产品类型、形状、配色，以及必须准确保留的外观", required: true },
      { key: "material", label: "材质与标识", placeholder: "材质、表面工艺；如需文字或标识，写明准确内容" },
      { key: "placement", label: "摆放与展示", placeholder: "产品朝向、支撑面、配件关系与展示重点" },
      ...sharedFields,
    ],
  },
  {
    id: "scene", name: "场景建筑", description: "组织空间层次、建筑和环境光", category: "场景建筑",
    fields: [
      { key: "subject", label: "场景主题", placeholder: "建筑或风景的核心主题、形态和环境特征", required: true },
      { key: "space", label: "空间层次", placeholder: "前景、中景、远景，以及道路、建筑和景物的位置关系" },
      { key: "environment", label: "时间与天气", placeholder: "季节、时段、天气及其对画面的可见影响" },
      ...sharedFields,
    ],
  },
];

export const templateAspectRatios = ["", "1:1", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9"];

/** Only filled values become instructions; placeholder examples are never submitted. */
export function composeTemplatePrompt(template: PromptTemplate, values: TemplateValues): string {
  const sections = template.fields.flatMap((field) => {
    const value = values[field.key]?.trim();
    return value ? [`${field.label}：\n${value}`] : [];
  });
  if (values.aspectRatio?.trim()) sections.push(`画幅比例：\n${values.aspectRatio.trim()}`);
  return sections.join("\n\n");
}

export function createTemplatePromptDraft(template: PromptTemplate, values: TemplateValues): PromptInput {
  if (!values.subject?.trim()) throw new Error("请先填写主体，再带入编辑器。");
  const draft = createBlankPromptDraft();
  return {
    ...draft,
    title: values.title?.trim() || values.subject.trim().split("\n")[0].slice(0, 40),
    category: template.category,
    positive: composeTemplatePrompt(template, values),
    parameters: values.aspectRatio?.trim() ? { aspectRatio: values.aspectRatio.trim() } : {},
  };
}
