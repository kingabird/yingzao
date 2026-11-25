import type { PoseAsset, PoseVariant } from "./pose-assets";

export type NeutralPoseOption = { pose: PoseAsset; variant: PoseVariant };
export type CodexGenerationMode = "fixed-outfit" | "new-outfit";

export type CodexGenerationRequirements = {
  scene: string;
  outfit: string;
  composition: string;
  style: string;
  aspectRatio: string;
  count: number;
};

function imagePosition(start: number, count: number) {
  return count === 1 ? `第 ${start} 张` : `第 ${start}–${start + count - 1} 张`;
}

export function buildCodexHandoffMessage({ mode, assetName, outfitAssetName, fixedOutfitName, identityCount, outfitCount, poseName, requirements }: {
  mode: CodexGenerationMode;
  assetName: string;
  outfitAssetName?: string;
  fixedOutfitName?: string;
  identityCount: number;
  outfitCount: number;
  poseName?: string;
  requirements: CodexGenerationRequirements;
}) {
  const sections = [
    "请严格区分以上参考图的职责，并根据以下要求进行图像生成。",
    `【具体生成要求】\n场景：${requirements.scene.trim()}\n服饰要求：${requirements.outfit.trim() || "以所选服饰参考为准；如未选择服饰参考，则保持人物资产的既有服装设定"}\n构图与景别：${requirements.composition.trim()}\n风格：${requirements.style.trim()}\n画幅：${requirements.aspectRatio}\n数量：${requirements.count} 张`,
  ];

  if (mode === "fixed-outfit") {
    if (fixedOutfitName) sections.push(`【本次穿搭】${fixedOutfitName}`);
    sections.push(`【固定穿搭控制】\n${imagePosition(1, outfitCount)}是数字人物“${assetName}”已经确认的固定穿搭，同时锁定人物身份与服装造型。保持同一张脸、五官比例、肤色、发型、身材比例、服装版型、材质、颜色和穿着关系；不要把原图的动作、镜头、背景或光线当作必须复制的内容。`);
  } else if (identityCount > 0) {
    sections.push(`【人物身份控制】\n${imagePosition(1, identityCount)}是数字资产“${assetName}”的身份参考。只提取并保持面部结构、五官比例、肤色、发型和整体人物特征；不要把这些图片的服装、动作、镜头、背景或光线当作必须复制的内容。多张身份图之间应保持同一人物身份。`);
  }
  if (mode === "new-outfit" && outfitCount > 0) {
    sections.push(`【服饰控制】\n${imagePosition(identityCount + 1, outfitCount)}来自服饰资产“${outfitAssetName || "未命名服饰"}”。服饰参考只提供服装版型、材质、颜色和穿着关系；不要使用服饰参考中的脸型、五官、发型、体型、动作、背景或人物身份。人物身份必须始终来自前面的身份参考。`);
  }
  if (mode === "fixed-outfit" && poseName) {
    sections.push(`【动作控制】\n第 ${identityCount + outfitCount + 1} 张是动作“${poseName}”的中性人体模型，只用于控制身体动作、重心、肢体方向、遮挡、接触关系、镜头视角和构图；不要继承中性模型的外貌、材质、服装或身份。`);
  }

  sections.push(mode === "fixed-outfit"
    ? "【组合规则】\n固定穿搭负责人物身份和服装，动作参考只负责姿态与镜头。生成时保持身份与穿搭稳定，同时让身体结构、重心和接触关系自然。"
    : "【组合规则】\n人物身份与服饰控制必须相互独立。先判断每张参考图的职责，再生成身份稳定、服饰准确、自然站立且服装无遮挡的棚拍定妆图。不得平均或混合参考图中的人物身份。"
  );

  return sections.join("\n\n");
}

export function neutralPoseOptions(poses: PoseAsset[]): NeutralPoseOption[] {
  return poses
    .filter((pose) => pose.status === "active")
    .map((pose) => {
      const variants = pose.variants
        .filter((variant) => variant.role === "neutral")
        .sort((left, right) => Number(/neutral-articulated-v1/i.test(right.label)) - Number(/neutral-articulated-v1/i.test(left.label))
          || Number(right.id === pose.primaryVariantId) - Number(left.id === pose.primaryVariantId)
          || right.createdAt.localeCompare(left.createdAt));
      return variants[0] ? { pose, variant: variants[0] } : undefined;
    })
    .filter((option): option is NeutralPoseOption => Boolean(option));
}
