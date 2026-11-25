export type PromptPresetLanguage = "en" | "zh";

type ImageStylePresetCopy = {
  styleMedium: string;
  compositionFraming: string;
};

export type ImageStylePreset = {
  id: string;
  label: Record<PromptPresetLanguage, string>;
  description: Record<PromptPresetLanguage, string>;
  en: ImageStylePresetCopy;
  zh: ImageStylePresetCopy;
};

export const imageStylePresets: readonly ImageStylePreset[] = [
  {
    id: "editorial-portrait",
    label: { en: "Editorial Portrait", zh: "杂志肖像" },
    description: { en: "Editorial portrait · 35mm · shallow depth of field", zh: "杂志感肖像 · 35mm · 浅景深" },
    en: { styleMedium: "editorial portrait photography, photorealistic, subtle film grain", compositionFraming: "vertical composition, 35mm lens, shallow depth of field" },
    zh: { styleMedium: "编辑肖像摄影、写实摄影、细腻胶片颗粒", compositionFraming: "竖幅构图、35mm 镜头、浅景深" },
  },
  {
    id: "cinematic-still",
    label: { en: "Cinematic Still", zh: "电影静帧" },
    description: { en: "Cinematic still · 50mm · layered depth", zh: "电影静帧 · 50mm · 层次景深" },
    en: { styleMedium: "cinematic still photography, photorealistic, restrained film grain", compositionFraming: "widescreen composition, 50mm lens, layered depth" },
    zh: { styleMedium: "电影静帧摄影、写实摄影、克制胶片颗粒", compositionFraming: "宽画幅构图、50mm 镜头、层次分明的景深" },
  },
  {
    id: "natural-documentary",
    label: { en: "Natural Documentary", zh: "自然纪实" },
    description: { en: "Natural documentary · ambient light · candid moment", zh: "自然纪实 · 环境光 · 瞬间感" },
    en: { styleMedium: "natural documentary photography, photorealistic, authentic texture", compositionFraming: "observational framing, environmental context, candid moment" },
    zh: { styleMedium: "自然纪实摄影、写实摄影、真实质感", compositionFraming: "观察式构图、保留环境语境、抓拍瞬间感" },
  },
  {
    id: "high-fashion",
    label: { en: "High Fashion", zh: "高级时尚" },
    description: { en: "High fashion · clean styling · polished light", zh: "高级时尚 · 干净造型 · 精致光影" },
    en: { styleMedium: "high fashion editorial photography, photorealistic, polished finish", compositionFraming: "full-length fashion composition, intentional negative space" },
    zh: { styleMedium: "高级时尚编辑摄影、写实摄影、精致成片质感", compositionFraming: "全身时尚构图、有意识的留白" },
  },
  {
    id: "studio-product",
    label: { en: "Studio Product", zh: "棚拍产品" },
    description: { en: "Studio product · crisp detail · clean backdrop", zh: "产品棚拍 · 清晰质感 · 干净背景" },
    en: { styleMedium: "premium studio product photography, photorealistic, crisp material detail", compositionFraming: "clean product composition, controlled negative space" },
    zh: { styleMedium: "高质感棚拍产品摄影、写实摄影、清晰材质细节", compositionFraming: "干净的产品构图、可控留白" },
  },
  {
    id: "japanese-film",
    label: { en: "Japanese Film", zh: "日系胶片" },
    description: { en: "Japanese film · soft color · everyday mood", zh: "日系胶片 · 柔和色彩 · 日常感" },
    en: { styleMedium: "Japanese film photography, photorealistic, soft color palette, fine grain", compositionFraming: "intimate everyday framing, gentle depth of field" },
    zh: { styleMedium: "日系胶片摄影、写实摄影、柔和色彩、细腻颗粒", compositionFraming: "亲近的日常构图、柔和景深" },
  },
];

const labels = {
  en: { styleMedium: "Style/medium", compositionFraming: "Composition/framing", separator: ":" },
  zh: { styleMedium: "风格与媒介", compositionFraming: "构图与景别", separator: "：" },
} as const;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePrompt(value: string) {
  return value.replace(/\n{3,}/g, "\n\n").trim();
}

function updateSection(prompt: string, label: string, separator: string, value: string, action: "add" | "remove") {
  const section = new RegExp(`(^|\\n\\n)(${escapeRegExp(label)})[：:]\\n([\\s\\S]*?)(?=\\n\\n[^\\n]+[：:]\\n|$)`);
  const match = section.exec(prompt);

  if (!match) return action === "add" ? normalizePrompt(`${prompt.trim()}\n\n${label}${separator}\n${value}`) : normalizePrompt(prompt);

  const current = match[3].trim();
  if (action === "add") {
    if (current.split("\n").includes(value)) return normalizePrompt(prompt);
    return normalizePrompt(`${prompt.slice(0, match.index)}${match[1]}${match[2]}${separator}\n${current ? `${current}\n${value}` : value}${prompt.slice(match.index + match[0].length)}`);
  }

  const next = current.split("\n").filter((line) => line.trim() !== value).join("\n").trim();
  if (next) return normalizePrompt(`${prompt.slice(0, match.index)}${match[1]}${match[2]}${separator}\n${next}${prompt.slice(match.index + match[0].length)}`);
  return normalizePrompt(`${prompt.slice(0, match.index)}${prompt.slice(match.index + match[0].length)}`);
}

export function promptPresetLanguage(prompt: string): PromptPresetLanguage {
  return /[\u3400-\u9fff]/.test(prompt) ? "zh" : "en";
}

export function isImageStylePresetApplied(prompt: string, preset: ImageStylePreset, language = promptPresetLanguage(prompt)) {
  const copy = preset[language];
  return prompt.includes(copy.styleMedium) && prompt.includes(copy.compositionFraming);
}

export function toggleImageStylePreset(prompt: string, preset: ImageStylePreset, language = promptPresetLanguage(prompt)) {
  const copy = preset[language];
  const label = labels[language];
  const action = isImageStylePresetApplied(prompt, preset, language) ? "remove" : "add";
  const withStyle = updateSection(prompt, label.styleMedium, label.separator, copy.styleMedium, action);
  return updateSection(withStyle, label.compositionFraming, label.separator, copy.compositionFraming, action);
}
