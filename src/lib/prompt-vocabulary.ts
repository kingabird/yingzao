import { composePromptSentences } from "./prompt-sentences";

export type PromptGroup = { id: string; label: string; section: string; multiple?: boolean; options: { id: string; label: string; text: string }[] };
function group(id: string, label: string, section: string, entries: string[], multiple = true): PromptGroup {
  return { id, label, section, multiple, options: entries.map((entry, index) => { const [label, text = label] = entry.split("|"); return { id: `${id}-${index}`, label, text }; }) };
}
export const promptGroups: PromptGroup[] = [
  group("background", "人物背景", "人物", ["亚洲人|亚洲人物", "欧美人|欧美人物", "东亚人|东亚人物"]),
  group("age", "年龄感", "人物", ["成年青年|成年青年人物", "成熟成年人|成熟成年人物", "中年|中年人物", "老年|老年人物"]),
  group("presentation", "人物", "人物", ["女性|女性", "男性|男性", "中性外观|中性外观"]),
  group("mood", "整体气质", "人物", ["清爽自然", "温柔沉静", "利落干练", "松弛随性", "明朗有活力", "克制冷静"], true),
  group("face", "脸型", "人物", ["椭圆脸|椭圆脸，面部轮廓流畅", "圆脸|圆脸，面部轮廓圆润", "长脸|偏长脸，轮廓修长", "方脸|方脸，下颌转折清晰", "心形脸|心形脸，额头较宽、下巴收窄", "菱形脸|菱形脸，颧部较宽、额头和下颌较窄"]),
  group("cheekbone", "颧骨", "人物", ["平缓|颧骨平缓", "清晰|颧骨清晰"]),
  group("cheek", "面颊", "人物", ["饱满|面颊自然饱满", "偏瘦|面颊偏瘦"]),
  group("jaw", "下颌与下巴", "人物", ["柔和圆润|下颌线柔和，下巴圆润", "清晰利落|下颌线清晰，下巴轮廓利落", "略尖|下巴略尖"]),
  group("brow", "眉形", "人物", ["平直|平直自然眉", "弧形|柔和弧形眉", "浓密|浓密眉毛", "纤细|纤细眉毛"]),
  group("eye", "眼形", "人物", ["杏眼", "细长眼", "圆眼"]),
  group("eyelid", "眼皮", "人物", ["单眼皮", "内双", "双眼皮|清晰双眼皮"]),
  group("nose", "鼻形", "人物", ["平缓|鼻梁平缓，鼻尖自然", "挺直|鼻梁挺直", "圆润鼻尖|鼻尖圆润", "略宽鼻翼|鼻翼略宽"]),
  group("lip", "唇形", "人物", ["薄唇", "饱满|唇形饱满", "清晰唇峰|唇峰清晰", "柔和轮廓|唇部轮廓柔和"]),
  group("skin", "肤色深浅", "人物", ["浅肤色", "中等肤色", "深肤色"]),
  group("undertone", "肤色底调", "人物", ["暖调|暖调肤色底色", "冷调|冷调肤色底色", "中性|中性肤色底色"]),
  group("texture", "皮肤细节", "人物", ["自然纹理|保留细小毛孔与轻微肤色变化", "雀斑|面部有少量自然雀斑", "细纹|保留眼角与面部自然细纹"], true),
  group("makeup", "整体妆感", "人物", ["素颜|素颜，无明显彩妆", "伪素颜|伪素颜妆感，妆痕轻微自然", "自然淡妆|自然清淡的妆容", "精致日常妆|精致日常妆容", "晚宴浓妆|轮廓与色彩鲜明的晚宴浓妆", "创意妆|具有艺术表现力的创意妆容"]),
  group("foundation", "底妆", "人物", ["自然肤感|自然肤感底妆，保留皮肤纹理", "轻薄透亮|轻薄透亮的底妆", "水光|水光底妆，皮肤带有柔和润泽光感", "柔雾哑光|柔雾哑光底妆"]),
  group("eyeMakeup", "眼妆", "人物", ["无明显眼妆|无明显眼妆", "大地色|大地色眼影", "粉棕色|粉棕色眼影", "细眼线|贴近睫毛根部的细眼线", "猫眼眼线|眼尾上扬的猫眼眼线", "烟熏|层次晕染的烟熏眼妆", "珠光亮片|带有珠光与细小亮片的眼妆"]),
  group("browMakeup", "眉妆", "人物", ["自然毛流眉|自然毛流眉妆，眉毛根根清晰", "柔和平眉|柔和平眉妆", "弧形眉|柔和弧形眉妆", "挑眉|眉峰略高的挑眉妆"]),
  group("blush", "腮红", "人物", ["裸色|自然裸色腮红", "蜜桃|蜜桃色腮红", "玫瑰粉|玫瑰粉色腮红", "晒伤感|横跨面颊与鼻梁的轻微晒伤感腮红", "无明显腮红|无明显腮红"]),
  group("lipColor", "唇色", "人物", ["裸色|裸色唇妆", "豆沙色|豆沙色唇妆", "奶茶色|奶茶色唇妆", "珊瑚色|珊瑚色唇妆", "正红|正红色唇妆", "莓果色|莓果色唇妆"]),
  group("lipFinish", "唇部质感", "人物", ["自然润泽|唇部自然润泽", "哑光|哑光唇部质感", "镜面唇釉|镜面唇釉质感，唇部光泽清晰"]),
  group("hairLength", "发型长度", "人物", ["齐耳短发", "齐肩发", "长发", "低马尾", "松散盘发", "剃短发"]),
  group("hairTexture", "头发质感", "人物", ["直发|头发自然顺直", "微卷|头发自然微卷", "蓬松卷发|头发蓬松卷曲"]),
  group("hairColor", "发色", "人物", ["黑色|黑色头发", "深棕|深棕色头发", "浅棕|浅棕色头发", "金色|金色头发", "灰白|灰白发丝"]),
  group("build", "整体体型", "人物", ["纤细|体型纤细轻盈", "匀称|体型匀称，躯干与四肢比例自然", "健美|体格结实健美，肌肉线条适度", "丰润|体型丰润，身体轮廓柔和", "壮实|体格宽厚壮实"]),
  group("shoulder", "肩部", "人物", ["窄肩|肩部较窄", "适中|肩宽适中", "宽肩|肩部宽阔"]),
  group("torso", "躯干", "人物", ["修长|躯干修长", "紧凑|躯干紧凑"]),
  group("waist", "腰胯", "人物", ["腰线清晰|腰线明显，腰胯过渡自然", "轮廓平缓|腰腹轮廓平缓", "宽胯|胯部较宽", "窄胯|胯部较窄"]),
  group("limbs", "四肢", "人物", ["纤细|四肢纤细", "匀称|四肢匀称", "结实|手臂与腿部结实", "修长|四肢修长", "饱满|手臂与腿部自然饱满"]),
  group("subject", "主体类型", "主体", ["单人|画面以一位人物为主体", "双人|画面包含两位人物", "产品|以产品为视觉中心，准确呈现产品外观", "建筑|以建筑形态与空间关系为主体", "植物|以植物的枝叶与形态为主体", "动物|以动物为主体，保留自然外形与毛发细节", "器物|以器物的形态与材质为主体"]),
  group("outfit", "服饰", "服饰与动作", ["衬衫|衬衫", "西装|西装", "针织|针织衣物", "长裙|长裙", "牛仔|牛仔服饰"]),
  group("action", "动作", "服饰与动作", ["自然站立|自然站立，重心稳定，肩膀放松", "坐姿|坐在座椅上，臀部与椅面接触，腿部姿态自然", "行走|行走中的瞬间，支撑腿与迈步腿关系明确", "回望|略微转身回望，头部与肩部方向协调", "持物|手部自然握持指定物品，接触关系清晰"]),
  group("gaze", "视线与表情", "服饰与动作", ["看向镜头|视线看向镜头，表情放松", "看向画外|视线落在画面外的明确方向", "轻微微笑|嘴角轻轻上扬，面部肌肉放松", "专注|视线专注于当前动作或物品"]),
  group("scene", "环境", "场景", ["街道|城市街道", "咖啡馆|咖啡馆内部", "室内|室内空间", "海边|开阔海岸，远处海平线清晰", "森林|具有前中后景层次的树林", "棚拍|摄影棚背景", "庭院|安静庭院，建筑与植物位置自然"]),
  group("time", "时间与天气", "场景", ["清晨|清晨场景", "午后|午后场景", "黄昏|黄昏场景", "夜晚|夜间环境，保留合理明暗层次", "阴天|阴天漫射光", "雨后|雨后地面湿润，有自然反光"]),
  group("framing", "景别", "构图", ["特写|特写构图，突出主体局部细节", "半身|半身构图", "全身|全身完整入镜，头顶与脚下留有空间", "远景|远景构图，交代主体与环境的关系"]),
  group("camera", "视角", "构图", ["平视|平视机位，透视自然", "俯视|从上方向下观察主体", "低机位|低机位仰视，保持合理透视", "侧面|从主体侧面观察", "斜侧面|从主体前方斜侧面观察"]),
  group("layout", "布局", "构图", ["居中|主体居中，视觉重点集中", "三分法|主体置于三分线附近", "留白|画面保留明确的呼吸空间", "前景遮挡|用少量前景元素建立空间层次", "对称|构图具有清晰的对称关系"]),
  group("light", "光线", "光线与色彩", ["柔光|柔和光线，阴影边缘平缓", "硬光|方向明确的硬光与清晰阴影", "侧光|侧向来光，表现主体体积", "逆光|光源位于主体后方，边缘形成自然轮廓光", "窗光|窗外自然光从侧面进入", "漫射光|均匀漫射光，保留细节"]),
  group("palette", "色彩", "光线与色彩", ["暖色|整体色彩偏暖", "冷色|整体色彩偏冷", "低饱和|克制的低饱和色彩", "黑白|黑白画面，以明暗与质感组织视觉", "自然色|真实自然的色彩关系"]),
  group("style", "表现方式", "风格与材质", ["写实摄影|写实摄影质感，保留真实细节", "电影感|电影画面风格，光影与色彩克制", "纪实|自然纪实摄影，具有生活中的瞬间感", "胶片|细腻胶片颗粒与柔和色彩过渡", "水彩|水彩表现，保留纸张纹理与颜料晕染", "油画|油画表现，保留笔触和颜料层次", "3D|精细三维渲染，材质与光照关系可信"]),
  group("material", "材质", "风格与材质", ["金属|真实金属反射与表面细节", "玻璃|自然的玻璃透射、折射与反光", "织物|清晰的织物纹理与自然褶皱", "木材|细腻木纹与自然表面变化", "陶瓷|细腻陶瓷釉面与柔和高光", "混凝土|保留混凝土孔隙与细微色差"]),
  group("constraints", "通用约束", "约束", ["不加文字|不添加未指定的文字、标志或水印", "保持人物身份|保持指定参考人物的身份与五官比例一致", "保持主体外观|保持参考主体的关键外形与配色一致", "自然解剖|人物肢体、关节、支撑与接触关系自然合理", "完整主体|主体关键部位完整入镜，避免意外裁切", "准确文字|需要呈现的文字严格按用户指定内容逐字保留", "保持发型|保持人物参考图中的发长、发色与发型", "保持服装|保持指定服装参考图中的服装款式、颜色、材质和穿着关系", "动作图仅参考姿态|动作参考图只提供动作、身体朝向和支撑关系，不使用其中的人物长相与服装", "服饰图仅参考穿搭|服饰参考图只提供服装款式、颜色、材质和穿着关系，不使用其中的人物身份"]),
];
export type PromptSelections = Record<string, string[]>;
export type PromptBlock = { id: string; name: string; text: string; enabled: boolean; target: string; sourceId?: string };
export type PromptCombinationInput = { name: string; selections: PromptSelections; custom: string; text: string; blocks?: PromptBlock[] };
export type PromptCombination = PromptCombinationInput & { id: string; revision: number; createdAt: string; updatedAt: string };
export const promptSections = ["主体", "人物", "服饰与动作", "场景", "构图", "光线与色彩", "风格与材质", "约束"];
export function togglePromptOption(selections: PromptSelections, groupId: string, optionId: string): PromptSelections {
  const group = promptGroups.find((item) => item.id === groupId);
  if (!group?.options.some((item) => item.id === optionId)) return selections;
  const current = selections[groupId] ?? [];
  return { ...selections, [groupId]: current.includes(optionId) ? current.filter((id) => id !== optionId) : group.multiple ? [...current, optionId] : [optionId] };
}
export function composePromptDescription(selections: PromptSelections, custom: string): string {
  const paragraphs = composePromptSentences(promptGroups, promptSections, selections);
  if (custom.trim()) paragraphs.push(custom.trim());
  return paragraphs.join("\n\n");
}
// Kept solely to recognize previously generated snapshots; never rewrites storage.
export function composeLegacyPromptDescription(selections: PromptSelections, custom: string): string {
  const paragraphs = promptSections.map((section) => promptGroups.filter((group) => group.section === section).flatMap((group) => group.options.filter((option) => selections[group.id]?.includes(option.id)).map((option) => option.text)).join("；")).filter(Boolean).map((text) => `${text}。`);
  if (custom.trim()) paragraphs.push(custom.trim());
  return paragraphs.join("\n\n");
}
