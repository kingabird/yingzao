"use client";

import type { useVideoProjectEditor } from "../use-video-project-editor";
import { composeVideoShotPrompt } from "@/lib/video-shot-prompts";
import { StageHeading } from "../video-workspace-presentation";

export default function PackageReviewStages({ controller }: { controller: ReturnType<typeof useVideoProjectEditor> }) {
  const { copyPackage, frameCount, project, review } = controller;
  return <>
          <article className="video-stage-section" id="stage-package">
            <StageHeading
              state={project.shots.length ? "current" : "pending"}
              title="提示词包"
              description="导出镜头文本、连续性约束和已归档关键帧链接；不会调用视频模型。"
              meta="JSON"
              action={
                <div className="video-package-actions">
                  <button className="video-secondary-action" type="button" onClick={() => copyPackage(false)}>
                    复制 JSON
                  </button>
                  <button className="video-secondary-action" type="button" onClick={() => copyPackage(true)}>
                    下载 JSON
                  </button>
                </div>
              }
            />
            <pre className="video-package-preview">
              {JSON.stringify(
                {
                  continuity: "保持同一人物身份、脸型与五官清晰度、发型、服装色彩和场景光线连续；电影静帧摄影、写实摄影、克制胶片颗粒、50mm 镜头、层次分明的景深。",
                  scenes: project.scenes,
                  shots: project.shots.map((shot) => ({
                    order: shot.order,
                    scene: project.scenes.find((scene) => scene.id === shot.sceneId),
                    title: shot.title,
                    durationSec: shot.durationSec,
                    prompt: composeVideoShotPrompt(shot),
                    frameCount: shot.frames.length,
                  })),
                },
                null,
                2,
              )}
            </pre>
          </article>
          <article className="video-stage-section" id="stage-review">
            <StageHeading state={review.issues.length ? "current" : "complete"} title="生成前审阅" description="检查时长、镜头提示词和关键帧是否已经足够支撑外部视频生成。" meta={review.issues.length ? `${review.issues.length} 项待补充` : "已通过"} />
            <div className={review.issues.length ? "video-review-list is-warning" : "video-review-list is-ready"}>
              {review.issues.length ? (
                review.issues.map((issue) => (
                  <p key={issue}>
                    <b>待完善</b>
                    {issue}
                  </p>
                ))
              ) : (
                <p>
                  <b>已就绪</b>时长、镜头提示词和关键帧均已齐全。
                </p>
              )}
            </div>
            <div className="video-review-summary">
              <span>
                目标时长 <b>{project.targetDurationSec} 秒</b>
              </span>
              <span>
                当前时长 <b>{review.total} 秒</b>
              </span>
              <span>
                关键帧 <b>{frameCount} 张</b>
              </span>
            </div>
          </article>
  </>;
}
