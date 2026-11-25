import type { PromptGroup, PromptSelections } from "./prompt-vocabulary";

type Option = PromptGroup["options"][number];
type Picked = (id: string) => Option[];
const clause = (parts: string[]) => parts.filter(Boolean).join("，");
const sentence = (parts: string[]) => {
  const text = clause(parts);
  return text ? `${text}。` : "";
};
const texts = (options: Option[]) => options.map(option => option.text);

// Only merge unambiguous dimensions. Conflicting choices remain in the output
// and continue to be handled by the separate, non-blocking warning rules.
function identity(pick: Picked) {
  const background = pick("background"), age = pick("age"), presentation = pick("presentation");
  if ([background, age, presentation].some(options => options.length > 1)) {
    return clause([...texts(background), ...texts(age), ...texts(presentation)]);
  }
  const ageWords: Record<string, string> = {
    "age-0": "年轻成年", "age-1": "成熟成年", "age-2": "中年", "age-3": "老年",
  };
  const ageText = age[0] ? (ageWords[age[0].id] ?? age[0].text.replace(/人物$/, "")) : "";
  const backgroundText = background[0]?.text.replace(/人物$/, "") ?? "";
  const appearance = presentation[0];
  const gender = appearance && ["presentation-0", "presentation-1"].includes(appearance.id) ? appearance.text : "";
  const subject = ageText || backgroundText || gender ? `${ageText}${backgroundText}${gender || "人物"}` : "";
  // No implied count, smile, action, or gender when only neutral appearance is selected.
  return clause([subject, appearance && !gender ? appearance.text : ""]);
}

function hair(pick: Picked) {
  const length = pick("hairLength").filter(option => !["hairLength-3", "hairLength-4"].includes(option.id));
  const style = pick("hairLength").filter(option => ["hairLength-3", "hairLength-4"].includes(option.id));
  const color = pick("hairColor"), texture = pick("hairTexture");
  if ([length, style, color, texture].some(options => options.length > 1)) {
    return sentence([...texts(pick("hairLength")), ...texts(texture), ...texts(color)]);
  }
  const colorText = color[0]?.text.replace(/头发$/, "").replace(/灰白发丝$/, "灰白色") ?? "";
  const lengthText = length[0]?.text ?? "";
  // "剃短发" describes a cut rather than a noun that can follow a color.
  const base = length[0]?.id === "hairLength-5"
    ? clause([lengthText, color[0]?.text ?? ""])
    : colorText || lengthText ? `${colorText}${lengthText || "头发"}` : "";
  return sentence([
    base,
    texture[0] ? (base ? texture[0].text.replace(/^头发/, "") : texture[0].text) : "",
    style[0] ? `发型为${style[0].text}` : "",
  ]);
}

/** Deterministic formatting only: selected vocabulary in, no inferred details out. */
export function composePromptSentences(groups: PromptGroup[], sections: string[], selections: PromptSelections): string[] {
  const pick: Picked = id => groups.find(group => group.id === id)?.options.filter(option => selections[id]?.includes(option.id)) ?? [];
  const consumed = new Set<string>();
  const take = (...ids: string[]) => {
    ids.forEach(id => consumed.add(id));
    return ids.flatMap(id => texts(pick(id)));
  };
  const line = (...ids: string[]) => sentence(take(...ids));

  return sections.map(section => {
    let sentences: string[] = [];
    switch (section) {
      case "人物": {
        take("background", "age", "presentation", "hairLength", "hairTexture", "hairColor");
        const mood = take("mood");
        sentences = [
          sentence([identity(pick), mood.length ? `气质${mood.join("、")}` : ""]),
          line("face", "cheekbone", "cheek", "jaw"),
          line("brow", "eye", "eyelid", "nose", "lip"),
          line("skin", "undertone", "texture"),
          line("makeup", "foundation"),
          line("eyeMakeup", "browMakeup"),
          line("blush", "lipColor", "lipFinish"),
          hair(pick), line("build", "shoulder", "torso", "waist", "limbs"),
        ];
        break;
      }
      case "服饰与动作": {
        const outfit = take("outfit");
        sentences = [outfit.length ? sentence([`服饰为${outfit.join("、")}`]) : "", line("action"), line("gaze")];
        break;
      }
      case "场景": {
        const scene = take("scene");
        take("time");
        const time = pick("time").map(option => ["time-0", "time-1", "time-2"].includes(option.id)
          ? `时间为${option.text.replace(/场景$/, "")}` : option.text);
        sentences = [scene.length ? sentence([`场景为${clause(scene)}`]) : "", sentence(time)];
        break;
      }
      case "构图": sentences = [line("framing"), line("camera"), line("layout")]; break;
      case "光线与色彩": sentences = [line("light"), line("palette")]; break;
      case "风格与材质": sentences = [line("style"), line("material")]; break;
      case "主体": sentences = [line("subject")]; break;
      case "约束": sentences = [line("constraints")]; break;
    }
    // New groups remain usable even before a dedicated sentence rule is added.
    for (const group of groups.filter(group => group.section === section && !consumed.has(group.id))) {
      sentences.push(line(group.id));
    }
    return sentences.filter(Boolean).join("");
  }).filter(Boolean);
}
