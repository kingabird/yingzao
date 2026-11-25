"use client";

import Link from "next/link";
import type { VideoRelatedPrompt } from "@/lib/video-project-associations";
import type { useVideoProjectEditor } from "../use-video-project-editor";

function associationSourceLabel(source: VideoRelatedPrompt["associationSource"]) {
  if (source === "both") return "手动关联 · 关键帧来源";
  return source === "frame" ? "关键帧来源" : "手动关联";
}

export default function ProjectContextRail({ controller }: { controller: ReturnType<typeof useVideoProjectEditor> }) {
  const { assetAssociationTriggerRef, assetAssociations, associationSavingId, documentDialogTriggerRef,
    frameCount, project, projectStatus, promptAssociationTriggerRef, promptAssociations, removeAssetAssociation,
    removePromptAssociation, review, setAssociationDialog, setOpenDocumentId } = controller;
  return (
        <aside className="video-project-context" aria-labelledby="video-context-heading">
          <div className="video-context-heading">
            <p className="eyebrow">PROJECT CONTEXT</p>
            <h2 id="video-context-heading">关联内容</h2>
          </div>
          <dl className="video-context-stats">
            <div>
              <dt>项目状态</dt>
              <dd>{projectStatus.label}</dd>
            </div>
            <div>
              <dt>审阅</dt>
              <dd>{review.issues.length ? "待完善" : "已通过"}</dd>
            </div>
            <div>
              <dt>提示词</dt>
              <dd>{promptAssociations.length} 条</dd>
            </div>
            <div>
              <dt>数字资产</dt>
              <dd>{assetAssociations.length} 项</dd>
            </div>
            <div>
              <dt>项目文档</dt>
              <dd>{project.documents?.length || 0} 份</dd>
            </div>
          </dl>
          <section className="video-context-progress" aria-label="流程状态">
            <div>
              <span>流程状态</span>
              <strong>{review.issues.length ? "待完善" : "已就绪"}</strong>
            </div>
            <div>
              <i
                style={{
                  width: `${review.issues.length ? Math.max(20, 100 - review.issues.length * 10) : 100}%`,
                }}
              />
            </div>
            <small>
              {project.shots.length} 个镜头 · {frameCount} 张关键帧 · {review.total}/{project.targetDurationSec} 秒
            </small>
          </section>
          <section className="video-context-section video-context-documents">
            <div>
              <p className="eyebrow">PROJECT DOCUMENTS</p>
              <h3>项目文档</h3>
            </div>
            {project.documents?.length ? (
              <ul>
                {project.documents.map((document) => (
                  <li key={document.id}>
                    <button
                      className="video-context-document-button"
                      onClick={(event) => {
                        documentDialogTriggerRef.current = event.currentTarget;
                        setOpenDocumentId(document.id);
                      }}
                      type="button"
                    >
                      <strong>{document.title}</strong>
                      <span>{document.images.length ? `${document.images.length} 张图片` : "纯文本"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>尚无项目文档。</p>
            )}
          </section>
          <section className="video-context-section">
            <div className="video-context-section-heading">
              <div>
              <p className="eyebrow">RELATED PROMPTS</p>
              <h3>关联提示词</h3>
              </div>
              <button ref={promptAssociationTriggerRef} onClick={() => setAssociationDialog("prompt")} type="button">选择提示词</button>
            </div>
            {promptAssociations.length ? (
              <ul>
                {promptAssociations.map((prompt) => (
                  <li key={prompt.id}>
                    <article className="video-context-association-card">
                      <Link href={prompt.href}>
                        <strong>{prompt.title}</strong>
                        <span>
                        {prompt.category} · {prompt.status} · {prompt.resultCount} 个结果
                        </span>
                        <small>{associationSourceLabel(prompt.associationSource)}</small>
                      </Link>
                      {prompt.canRemove ? <button aria-label={`移除提示词“${prompt.title}”的关联`} disabled={Boolean(associationSavingId)} onClick={() => void removePromptAssociation(prompt.id)} type="button">{associationSavingId === `prompt:${prompt.id}` ? "移除中…" : "移除"}</button> : null}
                    </article>
                  </li>
                ))}
              </ul>
            ) : (
              <p>尚无关联提示词。可以从提示词资料库选择一条内容。</p>
            )}
          </section>
          <section className="video-context-section">
            <div className="video-context-section-heading">
              <div>
              <p className="eyebrow">DIGITAL ASSETS</p>
              <h3>关联数字资产</h3>
              </div>
              <button ref={assetAssociationTriggerRef} onClick={() => setAssociationDialog("asset")} type="button">选择数字资产</button>
            </div>
            {assetAssociations.length ? (
              <ul>
                {assetAssociations.map((asset) => (
                  <li key={asset.id}>
                    <article className="video-context-association-card">
                      <Link href={asset.href}>
                        <strong>{asset.name}</strong>
                        <span>
                        {asset.kind} · v{asset.revision} · {asset.referenceCount} 张参考图
                        </span>
                        <small>{associationSourceLabel(asset.associationSource)}</small>
                      </Link>
                      {asset.canRemove ? <button aria-label={`移除数字资产“${asset.name}”的关联`} disabled={Boolean(associationSavingId)} onClick={() => void removeAssetAssociation(asset.id)} type="button">{associationSavingId === `asset:${asset.id}` ? "移除中…" : "移除"}</button> : null}
                    </article>
                  </li>
                ))}
              </ul>
            ) : (
              <p>尚无关联数字资产。可以选择人物、产品或建筑资产。</p>
            )}
          </section>
        </aside>
  );
}
