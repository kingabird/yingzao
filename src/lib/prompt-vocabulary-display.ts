import { promptGroups, type PromptGroup } from "./prompt-vocabulary";
const splits: Record<string, [string, number[]][]> = {
  hairLength: [["发长", [0,1,2,5]], ["发型", [3,4]]],
  eyeMakeup: [["眼妆整体", [0,5]], ["眼影颜色", [1,2]], ["眼线", [3,4]], ["眼影质感", [6]]],
  brow: [["眉形", [0,1]], ["眉毛浓淡", [2,3]]],
  time: [["时间", [0,1,2,3]], ["天气", [4,5]]],
  light: [["光线软硬", [0,1,5]], ["光线方向", [2,3]], ["光源", [4]]],
  camera: [["机位高低", [0,1,2]], ["观察方向", [3,4]]],
  gaze: [["视线", [0,1,3]], ["表情", [2]]],
  constraints: [["保持不变", [1,2,6,7]], ["参考用途", [8,9]], ["通用约束", [0,3,4,5]]],
};
const categories = [
  { label: "基础信息", ids: ["background", "age", "presentation", "mood"] },
  { label: "面部与五官", ids: ["face", "cheekbone", "cheek", "jaw", "brow", "eye", "eyelid", "nose", "lip"] },
  { label: "肤色与皮肤", ids: ["skin", "undertone", "texture"] },
  { label: "妆容", ids: ["makeup", "foundation", "eyeMakeup", "browMakeup", "blush", "lipColor", "lipFinish"] },
  { label: "头发", ids: ["hairLength", "hairTexture", "hairColor"] },
  { label: "体型与比例", ids: ["build", "shoulder", "torso", "waist", "limbs"] },
];
export type VocabularyView = PromptGroup & { key: string; category: string };
export const vocabularyViews: VocabularyView[] = promptGroups.flatMap(group => {
  const category = group.section === "人物" ? categories.find(item => item.ids.includes(group.id))?.label ?? "其他人物描述" : group.section;
  return (splits[group.id] ?? [[group.label, group.options.map((_, index) => index)]]).map(([label, indices], index) => ({ ...group, label, key: `${group.id}:${index}`, category: group.id === "constraints" ? index < 2 ? "参考图与一致性" : "通用约束" : category, options: indices.map(i => group.options[i]) }));
});
