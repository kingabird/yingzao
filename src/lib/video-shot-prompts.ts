export type VideoShotPromptParts = {
  purpose: string;
  actionEmotion: string;
  camera: string;
  sound: string;
  prompt: string;
  negativePrompt: string;
};

export function normalizeVideoShotPrompt(prompt: string) {
  return prompt.trim();
}

export function extractVideoShotImagePrompt(prompt: string) {
  const withoutHeader = prompt.replace(/^【镜头提示词】\s*/, "");
  const legacySection = /\n(?:叙事目的|动作与情绪|镜头语言|声音提示|避免)：/;
  const legacySectionIndex = withoutHeader.search(legacySection);
  return (legacySectionIndex >= 0 ? withoutHeader.slice(0, legacySectionIndex) : withoutHeader).replace(/^画面提示词：/, "").trim();
}

/** Collapses legacy shot notes into the one prompt editable in the UI. */
export function composeVideoShotPrompt(shot: VideoShotPromptParts) {
  if (![shot.purpose, shot.actionEmotion, shot.camera, shot.sound, shot.negativePrompt].some(Boolean)) return normalizeVideoShotPrompt(shot.prompt);
  const prompt = extractVideoShotImagePrompt(shot.prompt);
  const lines = [
    prompt && `画面提示词：${prompt}`,
    shot.purpose && `叙事目的：${shot.purpose}`,
    shot.actionEmotion && `动作与情绪：${shot.actionEmotion}`,
    shot.camera && `镜头语言：${shot.camera}`,
    shot.sound && `声音提示：${shot.sound}`,
    shot.negativePrompt && `避免：${shot.negativePrompt}`,
  ].filter(Boolean);
  return normalizeVideoShotPrompt(lines.join("\n"));
}
