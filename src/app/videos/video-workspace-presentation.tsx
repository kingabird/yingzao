import type { ReactNode } from "react";
import type { VideoShot } from "@/lib/video-projects";
import { composeVideoShotPrompt } from "@/lib/video-shot-prompts";
import type { VideoStageNavigationItem } from "./video-stage-navigation";

type StageState = VideoStageNavigationItem["state"];

const stateLabel: Record<StageState, string> = {
  complete: "已保存",
  current: "进行中",
  pending: "待补充",
};

export function frameRole(role: VideoShot["frames"][number]["role"]) {
  return role === "first-frame" ? "首帧" : role === "last-frame" ? "尾帧" : "参考帧";
}

export function framePreviewId(shotId: string, frameId: string) {
  return `${shotId}:${frameId}`;
}

export function splitVideoShotPromptFields(shot: VideoShot) {
  return composeVideoShotPrompt(shot)
    .split(/\n(?=(?:画面提示词|叙事目的|动作与情绪|镜头语言|声音提示|避免)：)/)
    .filter(Boolean);
}

export function StageHeading({ title, description, state, meta, action }: { title: string; description: string; state: StageState; meta?: string; action?: ReactNode }) {
  return (
    <header className="video-stage-heading">
      <div className="video-stage-title"><div><p className="eyebrow">VIDEO STAGE</p><h2>{title}</h2><p>{description}</p></div></div>
      <div className="video-stage-heading-meta"><span data-state={state}>{stateLabel[state]}</span>{meta ? <small>{meta}</small> : null}{action}</div>
    </header>
  );
}

export function EmptyStage({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="video-stage-empty"><div><strong>{title}</strong><p>{description}</p>{action}</div></div>;
}

export function ShotPromptText({ shot }: { shot: VideoShot }) {
  const fields = splitVideoShotPromptFields(shot);
  return (
    <div className="video-shot-prompt">
      <p className="eyebrow">GENERATION PROMPT</p>
      {fields.length ? <div className="video-shot-prompt-fields">{fields.map((field, index) => <p key={`${shot.id}-${index}`}>{field}</p>)}</div> : <p className="video-shot-prompt-empty">尚未填写提示词。</p>}
    </div>
  );
}
