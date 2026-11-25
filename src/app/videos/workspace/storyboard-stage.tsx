"use client";
/* eslint-disable @next/next/no-img-element -- project-local media is served by API routes. */

import type { useVideoProjectEditor } from "../use-video-project-editor";
import ImageOverlayActions, { ImageOverlayAction, imageOverlayHostClassName } from "@/app/components/image-overlay-actions";
import { EmptyStage, ShotPromptText, StageHeading, framePreviewId, frameRole } from "../video-workspace-presentation";

export default function StoryboardStage({ controller }: { controller: ReturnType<typeof useVideoProjectEditor> }) {
  const { activeSceneGroup, addScene, addShot, frameActionSaving, frameCount, frameFileUrl,
    framePreviewTriggerRef, lastSavedShotId, openFrameUploader, openSceneEditor, openShotEditor,
    openShotMenuId, project, sceneGroups, setActiveSceneId, setOpenShotMenuId, setPendingFrameDeleteId,
    setPreviewFrameId, shotMenuRef, shotMenuTriggerRef } = controller;
  return (
          <article className="video-stage-section" id="stage-storyboard">
            <StageHeading state={project.shots.length && frameCount ? "complete" : "current"} title="分镜脚本" description="每个镜头并列阅读已确认的画面与生成提示词；编辑时统一在一个提示词输入中维护。" meta={`${project.shots.length} 个镜头 · ${frameCount} 帧`} />
            <div className="video-scene-tab-bar">
              <div className="video-scene-tabs" role="tablist" aria-label="场次切换">
                {sceneGroups.map((group, index) => {
                  const { scene } = group;
                  return (
                    <button
                      aria-controls={`scene-panel-${scene.id}`}
                      aria-label={`场 ${String(scene.order).padStart(2, "0")}：${scene.title}`}
                      aria-selected={activeSceneGroup?.scene.id === scene.id}
                      className="video-scene-tab"
                      key={scene.id}
                      title={scene.title}
                      id={`scene-tab-${scene.id}`}
                      onClick={() => setActiveSceneId(scene.id)}
                      onKeyDown={(event) => {
                        const nextIndex = event.key === "ArrowRight" ? Math.min(index + 1, sceneGroups.length - 1) : event.key === "ArrowLeft" ? Math.max(index - 1, 0) : event.key === "Home" ? 0 : event.key === "End" ? sceneGroups.length - 1 : index;
                        if (nextIndex === index) return;
                        event.preventDefault();
                        const nextScene = sceneGroups[nextIndex].scene;
                        setActiveSceneId(nextScene.id);
                        document.getElementById(`scene-tab-${nextScene.id}`)?.focus();
                      }}
                      role="tab"
                      type="button"
                    >
                      场 {String(scene.order).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>
              <button aria-label="添加场次" className="video-scene-tab-add" onClick={(event) => addScene(event.currentTarget)} type="button">
                <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>
              </button>
            </div>
            {activeSceneGroup ? (
              <section aria-labelledby={`scene-tab-${activeSceneGroup.scene.id}`} className="video-scene-panel" id={`scene-panel-${activeSceneGroup.scene.id}`} role="tabpanel">
                <header className="video-scene-heading">
                  <span>场 {String(activeSceneGroup.scene.order).padStart(2, "0")}</span>
                  <div>
                    <h3>{activeSceneGroup.scene.title}</h3>
                    <p>{[activeSceneGroup.scene.setting, activeSceneGroup.scene.timeOfDay].filter(Boolean).join(" · ") || "待补充场景信息。"}</p>
                  </div>
                  <button aria-label={`编辑场 ${String(activeSceneGroup.scene.order).padStart(2, "0")}：${activeSceneGroup.scene.title}`} className="video-scene-heading-edit" onClick={(event) => openSceneEditor(activeSceneGroup.scene.id, event.currentTarget)} type="button">
                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m4 16.5-.8 4.3 4.3-.8L18.2 9.3l-3.5-3.5L4 16.5Zm8.6-9.7 3.5 3.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
                  </button>
                </header>
                {activeSceneGroup.shots.length ? (
                  <ol className="video-shot-cards">
                  {activeSceneGroup.shots.map((shot) => (
                  <li key={shot.id}>
                    <article className="video-shot-card">
                      <header>
                        <span className="video-shot-index">{String(shot.order).padStart(2, "0")}</span>
                        <div className="video-shot-header-copy">
                          <h3>{shot.title}</h3>
                          <p>{shot.durationSec} 秒</p>
                          {lastSavedShotId === shot.id ? (
                            <span className="video-shot-save-status" role="status">
                              已保存
                            </span>
                          ) : null}
                        </div>
                        <div className="video-shot-menu" ref={openShotMenuId === shot.id ? shotMenuRef : undefined}>
                          <button
                            aria-controls={`video-shot-menu-${shot.id}`}
                            aria-expanded={openShotMenuId === shot.id}
                            aria-haspopup="menu"
                            aria-label={`镜头 ${shot.order} 操作`}
                            className="video-shot-menu-trigger"
                            onClick={(event) => {
                              shotMenuTriggerRef.current = event.currentTarget;
                              setOpenShotMenuId((current) => (current === shot.id ? null : shot.id));
                            }}
                            type="button"
                          >
                            <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
                              <circle cx="5" cy="12" r="1.7" />
                              <circle cx="12" cy="12" r="1.7" />
                              <circle cx="19" cy="12" r="1.7" />
                            </svg>
                          </button>
                          {openShotMenuId === shot.id ? (
                            <div className="video-shot-menu-list" id={`video-shot-menu-${shot.id}`} role="menu">
                              <button role="menuitem" type="button" onClick={(event) => openShotEditor(shot.id, event.currentTarget, shotMenuTriggerRef.current || event.currentTarget)}>
                                编辑镜头
                              </button>
                              <button role="menuitem" type="button" onClick={(event) => openFrameUploader(shot.id, event.currentTarget, shotMenuTriggerRef.current || event.currentTarget)}>
                                添加图片
                              </button>
                              <button role="menuitem" type="button" onClick={(event) => addShot(event.currentTarget, shot.id, shotMenuTriggerRef.current || event.currentTarget)}>
                                在下方添加镜头
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </header>
                      <div className="video-shot-card-content">
                        <div className="video-shot-frames" aria-label={`镜头 ${shot.order} 的关键帧`}>
                          {shot.frames.length ? (
                            shot.frames.map((frame, index) => (
                              <figure className={imageOverlayHostClassName} key={frame.id}>
                                <button
                                  aria-label={`放大查看关键帧：${frame.label}`}
                                  className="video-frame-preview-trigger"
                                  onClick={(event) => {
                                    framePreviewTriggerRef.current = event.currentTarget;
                                    setPreviewFrameId(framePreviewId(shot.id, frame.id));
                                  }}
                                  type="button"
                                >
                                  <img alt={`${shot.title} · ${frameRole(frame.role)}：${frame.label}`} src={frameFileUrl(shot.id, frame.id)} />
                                </button>
                                <ImageOverlayActions label={`${frame.label}图片操作`}>
                                  <ImageOverlayAction aria-label={`删除关键帧：${frame.label}`} disabled={frameActionSaving} onClick={() => setPendingFrameDeleteId(frame.id)} tone="danger">
                                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                                      <path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                                    </svg>
                                  </ImageOverlayAction>
                                </ImageOverlayActions>
                                <figcaption title={frame.label}>{String(index + 1).padStart(2, "0")} · {frameRole(frame.role)}</figcaption>
                              </figure>
                            ))
                          ) : (
                            <div className="video-shot-frame-empty">尚未关联关键帧。添加图片后会复制为项目快照。</div>
                          )}
                        </div>
                        <ShotPromptText shot={shot} />
                      </div>
                    </article>
                  </li>
                  ))}
                  </ol>
                ) : (
                  <EmptyStage
                    title="还没有镜头"
                    description="先建立第一个镜头，再将已经确认的画面与它关联。"
                    action={
                      <button className="video-primary-action" type="button" onClick={(event) => addShot(event.currentTarget)}>
                        添加镜头
                      </button>
                    }
                  />
                )}
              </section>
            ) : (
              <EmptyStage
                title="还没有镜头"
                description="先建立第一个镜头，再将已经确认的画面与它关联。"
                action={
                  <button className="video-primary-action" type="button" onClick={(event) => addShot(event.currentTarget)}>
                    添加镜头
                  </button>
                }
              />
            )}
          </article>
  );
}
