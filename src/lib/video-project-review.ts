import { videoProjectFrameUrl } from "./video-project-media";
import type { VideoProject, VideoProjectReview, VideoReviewIssue } from "./video-project-schema";
import { composeVideoShotPrompt } from "./video-shot-prompts";

export function reviewVideoProject(project: VideoProject): VideoProjectReview {
  const totalDurationSec = project.shots.reduce((total, shot) => total + shot.durationSec, 0);
  const issues: VideoReviewIssue[] = [];
  if (!project.shots.length) {
    issues.push({ code: "no-shots", label: "尚未建立分镜", detail: "至少添加一个镜头后才能整理生成包。" });
  }
  if (project.shots.length && totalDurationSec !== project.targetDurationSec) {
    issues.push({ code: "duration", label: "总时长未对齐", detail: `当前 ${totalDurationSec} 秒，目标为 ${project.targetDurationSec} 秒。` });
  }
  for (const shot of project.shots) {
    if (!composeVideoShotPrompt(shot)) {
      issues.push({
        code: `prompt-${shot.id}`,
        label: `镜头 ${shot.order} 缺少生成提示词`,
        detail: "请在镜头提示词中补充画面、动作、镜头与声音要求。",
      });
    }
    if (!shot.frames.length) {
      issues.push({
        code: `frames-${shot.id}`,
        label: `镜头 ${shot.order} 没有关键帧`,
        detail: "从数字资产或已保存的生成结果显式保存一张关键帧。",
      });
    }
  }
  return { ready: issues.length === 0, totalDurationSec, issues };
}

export function buildVideoPromptPackage(project: VideoProject) {
  const review = reviewVideoProject(project);
  const scenes = project.scenes.map((scene) => ({ ...scene }));
  const scenesById = new Map(scenes.map((scene) => [scene.id, scene]));
  return {
    project: {
      id: project.id,
      title: project.title,
      aspectRatio: project.aspectRatio,
      targetDurationSec: project.targetDurationSec,
    },
    review,
    continuity: "保持同一人物身份、脸型与五官清晰度、发型、服装色彩和场景光线连续；电影静帧摄影、写实摄影、克制胶片颗粒、50mm 镜头、层次分明的景深。",
    scenes,
    shots: project.shots.map((shot) => ({
      ...shot,
      scene: scenesById.get(shot.sceneId),
      frames: shot.frames.map((frame) => ({
        ...frame,
        url: videoProjectFrameUrl(project.id, shot.id, frame.id, project.activeVersionId),
      })),
      promptText: [
        `场 ${String(scenesById.get(shot.sceneId)?.order || 1).padStart(2, "0")}｜${scenesById.get(shot.sceneId)?.title || "未分场"}`,
        `镜头 ${String(shot.order).padStart(2, "0")}｜${shot.title}`,
        `时长：${shot.durationSec} 秒`,
        composeVideoShotPrompt(shot),
      ]
        .filter(Boolean)
        .join("\n"),
    })),
  };
}
