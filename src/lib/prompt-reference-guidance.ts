import { promptGroups, type PromptBlock, type PromptSelections } from "./prompt-vocabulary";

// Stable built-in IDs are source markers, not records in the user's library.
export const builtinPromptFragments = [{
  id: "builtin:front-identity-portrait:v1",
  name: "正面标准照",
  section: "约束",
  text: "以指定参考图为人物身份依据。正面平视，表情自然，面部无遮挡，采用均匀柔和的光线，清楚呈现脸型与五官。",
}, {
  id: "builtin:strict-character-consistency:v1",
  name: "人物严格一致",
  section: "约束",
  text: "以指定的人物参考图作为唯一身份依据，保持同一人物的脸型、五官比例、眼形、鼻梁、唇形、下颌线、发际线、肤色与年龄感，不重新设计人物面孔。保持参考图中的发色、发型与整体气质。其他参考图仅用于各自指定的服饰、动作或场景，不参与人物身份塑造。",
}, {
  id: "builtin:turn-screen-left:v1",
  name: "向画面左侧轻转",
  section: "构图",
  text: "人物上半身向画面左侧轻转约 15–20°，肩部随身体自然转动。头部向同侧转约 30°，鼻尖朝向画面左侧，形成轻微的四分之三视角，双眼仍清楚可见。头部、颈部与肩部衔接自然，面部透视随角度正常变化。视线自然看向画面左前方，不必看镜头，表情安静、松弛。左右以最终画面为准，禁止镜像反转、水平翻转或左右对调，不以翻转右转图片代替左转姿态。",
}, {
  id: "builtin:turn-screen-right:v1",
  name: "向画面右侧轻转",
  section: "构图",
  text: "人物上半身向画面右侧轻转约 15–20°，肩部随身体自然转动。头部向同侧转约 30°，鼻尖朝向画面右侧，形成轻微的四分之三视角，双眼仍清楚可见。头部、颈部与肩部衔接自然，面部透视随角度正常变化。视线自然看向画面右前方，不必看镜头，表情安静、松弛。左右以最终画面为准，禁止镜像反转、水平翻转或左右对调，不以翻转左转图片代替右转姿态。",
}, {
  id: "builtin:profile-screen-left:v1",
  name: "左侧面（朝画面左侧）",
  section: "构图",
  text: "人物头部与上半身协调转至侧面，鼻尖明确朝向画面左侧，呈现清晰的侧脸轮廓及鼻梁、嘴唇和下巴的侧面关系。视线沿朝向自然看向画面左方，不看镜头；远侧眼睛随侧面角度自然遮挡，不强行露出双眼。颈部与肩部衔接自然，表情安静、松弛。左右以最终画面为准，禁止镜像反转、水平翻转或左右对调，不以翻转朝右的侧面图片代替朝左的侧面。",
}, {
  id: "builtin:profile-screen-right:v1",
  name: "右侧面（朝画面右侧）",
  section: "构图",
  text: "人物头部与上半身协调转至侧面，鼻尖明确朝向画面右侧，呈现清晰的侧脸轮廓及鼻梁、嘴唇和下巴的侧面关系。视线沿朝向自然看向画面右方，不看镜头；远侧眼睛随侧面角度自然遮挡，不强行露出双眼。颈部与肩部衔接自然，表情安静、松弛。左右以最终画面为准，禁止镜像反转、水平翻转或左右对调，不以翻转朝左的侧面图片代替朝右的侧面。",
}, {
  id: "builtin:rear-portrait:v1",
  name: "背面视角",
  section: "构图",
  text: "相机从人物正后方观察。人物头部、肩部与上半身自然背向镜头，不回头，不露出正面五官，清楚呈现后脑、头发与肩背轮廓。头部、颈部和肩部方向协调，姿态自然放松。",
}, {
  id: "builtin:chest-up-portrait:v1",
  name: "近景人像·胸口以上",
  section: "构图",
  text: "近景人像，胸口以上构图，完整保留头顶与下巴。采用 85mm 人像镜头的自然透视感，机位与眼睛基本平齐，保持人物原有面部比例，避免广角畸变和夸张透视。",
}, {
  id: "builtin:independent-series-pose:v1",
  name: "系列独立姿态",
  section: "约束",
  text: "生成同一人物的一组图片。每张图仅继承指定人物参考中的身份与面部特征，不沿用上一张的姿势、动作、视线、表情和构图。每张图的这些内容均以本张提示词为准，独立安排；未指定的部分自然处理，不默认复制上一张，也不为了求异而刻意夸张。",
}, {
  id: "builtin:clean-facial-texture:v1",
  name: "面部质感克制",
  section: "约束",
  text: "面部成像清晰干净，肤色自然连续，保留细腻、适度的真实皮肤纹理。减少斑驳色块、夸张毛孔、过量颗粒、异常泛红、灰暗污斑及杂乱碎影。保留既定光照方向与明暗层次，面部光影过渡自然连续。五官清晰但不过度锐化，不以塑料感磨皮消除真实细节，不额外添加污渍或斑点。",
}, {
  id: "builtin:natural-coordinated-pose:v1",
  name: "动作自然协调",
  section: "约束",
  text: "按本张指定动作保持自然协调，保留原有动作意图与幅度。头部、颈部、肩背、躯干和四肢衔接连贯，关节弯曲与旋转符合人体结构，身体重心与当前支撑或运动状态相匹配。手腕、手指和脚踝姿态自然，与物体接触的位置贴合，承重与受力关系可信；避免僵硬摆拍、勉强扭转、肢体穿插及接触错位。",
}, {
  id: "builtin:candid-moment:v1",
  name: "抓拍感",
  section: "约束",
  text: "动作呈现为真实生活中自然发生的一瞬，避免刻意定格摆拍。在保留本张已指定动作的前提下，可选择一个符合情境的轻微动作延续，例如刚停下脚步、准备转身、轻触头发、视线短暂停留或身体轻微前倾、侧转，不叠加全部示例。未另行指定表情时，微表情自然克制，眉眼、嘴角和下颌放松，避免夸张的表演式表情。抓拍感通过姿态与神态表达，不默认添加运动模糊。",
}];

export type PromptFragment = (typeof builtinPromptFragments)[number] & { revision: number };

export const referenceImageReminder = "生成时需同时提供对应参考图。保存组合只保存文字，不会自动附上图片。";
const referenceOptionIds = new Set(["constraints-1", "constraints-2", "constraints-6", "constraints-7", "constraints-8", "constraints-9"]);
const referencePhrases = [
  ...promptGroups.find(group => group.id === "constraints")!.options.filter(option => referenceOptionIds.has(option.id)).map(option => option.text),
  "以指定参考图为人物身份依据",
  "以指定的人物参考图作为唯一身份依据",
  "仅继承指定人物参考中的身份与面部特征",
];

// Recognize known reference wording after it is saved or converted to a block.
// This is a usage reminder, not image-attachment validation or free-text conflict analysis.
export function requiresReferenceImages(selections: PromptSelections, blocks: PromptBlock[] = []) {
  return (selections.constraints ?? []).some(id => referenceOptionIds.has(id))
    || blocks.some(block => block.enabled && referencePhrases.some(phrase => block.text.includes(phrase)));
}
