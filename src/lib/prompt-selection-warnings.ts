import { promptGroups, type PromptSelections } from "./prompt-vocabulary";

// Each set describes one dimension, not an entire UI category. Compatible
// dimensions (long hair + ponytail, soft light + backlight) remain independent.
const dimensions: [string, string, number[]?][] = [
  ["age", "年龄感"], ["face", "脸型"], ["cheekbone", "颧骨"], ["cheek", "面颊"],
  ["jaw", "下颌轮廓", [0, 1]], ["brow", "眉形", [0, 1]], ["brow", "眉毛浓淡", [2, 3]],
  ["eye", "眼形"], ["eyelid", "眼皮"], ["nose", "鼻梁", [0, 1]], ["lip", "唇部厚薄", [0, 1]],
  ["skin", "肤色深浅"], ["undertone", "肤色底调"],
  ["hairLength", "发长", [0, 1, 2, 5]], ["hairLength", "发型", [3, 4]],
  ["hairTexture", "头发质感"], ["hairColor", "发色"],
  ["shoulder", "肩部"], ["torso", "躯干"], ["waist", "腰部轮廓", [0, 1]], ["waist", "胯宽", [2, 3]],
  ["action", "身体状态", [0, 1, 2]], ["gaze", "视线方向", [0, 1]],
  ["time", "时间", [0, 1, 2, 3]], ["framing", "景别"],
  ["camera", "机位高低", [0, 1, 2]], ["camera", "观察方向", [3, 4]],
];

export function selectionWarnings(selections: PromptSelections): string[] {
  const warnings: string[] = [];
  const has = (group: string, index: number) => selections[group]?.includes(`${group}-${index}`) ?? false;
  const any = (group: string, indices: number[]) => indices.some(index => has(group, index));
  const selected = (groupId: string, indices?: number[]) => promptGroups.find(group => group.id === groupId)!.options.filter((option, index) => (!indices || indices.includes(index)) && selections[groupId]?.includes(option.id));
  for (const [group, label, indices] of dimensions) {
    const options = selected(group, indices);
    if (options.length > 1) warnings.push(`${label}：${options.map(option => `“${option.label}”`).join("、")}同时出现；描述同一主体或画面时，请确认是否需要并存。`);
  }
  if (has("background", 0) && has("background", 2)) warnings.push("亚洲人与东亚人的范围重叠，可保留更具体的一项。");
  if (has("background", 1) && any("background", [0, 2])) warnings.push("亚洲或东亚与欧美人物描述同时出现，请在补充中说明希望呈现的人物背景。");
  if (has("subject", 0) && has("subject", 1)) warnings.push("单人与双人同时出现，请确认画面人数。");
  if (has("hairLength", 5) && any("hairLength", [3, 4])) warnings.push("剃短发与低马尾或盘发同时出现，扎发所需的长度可能不足。");
  if (has("hairLength", 0) && has("hairLength", 4)) warnings.push("齐耳短发与松散盘发同时出现，请确认发长足以盘起。");
  if (has("build", 0) && any("build", [3, 4])) warnings.push("纤细与丰润或壮实的整体体型同时出现，请明确希望保留的体型特征。");
  if (has("limbs", 0) && has("limbs", 4)) warnings.push("四肢纤细与饱满同时出现，请检查描述是否一致。");

  const obviousMakeup = any("makeup", [1, 2, 3, 4, 5]) || selected("foundation").length > 0 || any("eyeMakeup", [1, 2, 3, 4, 5, 6]) || selected("browMakeup").length > 0 || any("blush", [0, 1, 2, 3]) || selected("lipColor").length > 0 || any("lipFinish", [1, 2]);
  if (has("makeup", 0) && obviousMakeup) warnings.push("素颜与底妆或彩妆同时出现；若需要有妆但自然的效果，可改用伪素颜或自然淡妆。");
  if (has("makeup", 4) && any("makeup", [1, 2])) warnings.push("晚宴浓妆与伪素颜或自然淡妆同时出现，请确认妆容浓淡。");
  if (has("foundation", 2) && has("foundation", 3)) warnings.push("水光与柔雾哑光底妆同时出现，表面光泽不同；如分区域使用，请补充说明。");
  if (has("eyeMakeup", 0) && any("eyeMakeup", [1, 2, 3, 4, 5, 6])) warnings.push("无明显眼妆与眼影、眼线或烟熏等眼妆同时出现，请确认眼妆强度。");
  if (has("blush", 4) && any("blush", [0, 1, 2, 3])) warnings.push("无明显腮红与具体腮红同时出现，请确认是否保留腮红。");
  if (has("lipFinish", 1) && has("lipFinish", 2)) warnings.push("哑光与镜面唇釉同时出现，唇部质感不同；如需局部叠加，请补充说明。");
  if (selected("lipColor").length > 1) warnings.push("唇色选择了多项；如需渐变或叠涂，请说明颜色的位置和比例。");
  if (selected("browMakeup", [1, 2, 3]).length > 1) warnings.push("平眉、弧形眉或挑眉同时出现，请确认眉妆形状；毛流感可与眉形组合。");

  if (has("light", 1) && any("light", [0, 5])) warnings.push("硬光与柔光或漫射光同时出现；如使用多个光源，请说明各自作用。");
  if (has("palette", 3) && any("palette", [0, 1, 4])) warnings.push("黑白画面与暖色、冷色或自然色同时出现，请明确是黑白影调还是保留彩色。");
  if (has("palette", 0) && has("palette", 1)) warnings.push("整体暖色与整体冷色同时出现；如需冷暖对比，请说明主体和背景的色彩分工。");
  if (has("layout", 0) && has("layout", 1)) warnings.push("主体居中与主体位于三分线同时出现，请明确主要主体的位置。");
  if (has("framing", 0) && has("constraints", 4)) warnings.push("突出局部的特写与完整主体入镜同时出现，请确认需要展示的范围。");
  if (has("action", 4)) warnings.push("持物：请在补充或片段中写明具体物品和持握关系。");
  if (has("constraints", 5)) warnings.push("准确文字：请在补充或片段中填写需要出现的具体文字。");
  return warnings;
}
