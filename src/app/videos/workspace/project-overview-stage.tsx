"use client";
/* eslint-disable @next/next/no-img-element -- project-local media is served by API routes. */

import type { useVideoProjectEditor } from "../use-video-project-editor";

export default function ProjectOverviewStage({ controller }: { controller: ReturnType<typeof useVideoProjectEditor> }) {
  const { activeVersion, adoptVersion, frameFileUrl, openOutputUploader, openProjectEditor, openVersionCreator,
    openVersionMenu, outputAspectRatio, outputDeleteSaving, outputDeleteTriggerRef, outputHeight, outputIdentity,
    outputSectionRef, project, projectCoverFrame, scriptOutline, frameCount, versionQuery, selectVersion, setOpenVersionMenu,
    setOutputAspectRatio, setPendingOutputDelete, versionMenuRef, versionMenuTriggerRef, versionSaving } = controller;
  return (
          <article className="video-stage-section video-project-preview-stage" id="stage-overview">
            <div className={`video-project-record video-project-record--${project.aspectRatio === "9:16" ? "portrait" : project.aspectRatio === "16:9" ? "landscape" : "square"}`}>
              <section className="video-project-record-copy" style={outputHeight ? { height: outputHeight } : undefined}>
                <div className="video-project-record-summary">
                  <div className="video-project-preview-kicker">
                    <span>01</span>
                    <p className="eyebrow">PROJECT PREVIEW</p>
                  </div>
                  <div className="video-project-title-row">
                    <h1 id="video-project-title">{project.title}</h1>
                    <button aria-label="编辑项目" className="video-project-edit-button" type="button" onClick={(event) => openProjectEditor(event.currentTarget)}>
                      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                        <path d="m4 16.5-.8 4.3 4.3-.8L18.2 9.3l-3.5-3.5L4 16.5Zm8.6-9.7 3.5 3.5m.4-7.1 1.3-1.3a1.8 1.8 0 0 1 2.5 0l1.8 1.8a1.8 1.8 0 0 1 0 2.5l-1.3 1.3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                      </svg>
                    </button>
                    <div className="video-project-version-switcher" ref={versionMenuRef}>
                      <button
                        aria-controls="video-project-version-menu"
                        aria-expanded={openVersionMenu}
                        aria-haspopup="menu"
                        aria-label="切换项目版本"
                        className="video-project-version-trigger"
                        onClick={(event) => {
                          versionMenuTriggerRef.current = event.currentTarget;
                          setOpenVersionMenu((current) => !current);
                        }}
                        type="button"
                      >
                        <span>{activeVersion?.name || "版本 A"}</span>
                        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                          <path d="m7 10 5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                        </svg>
                      </button>
                      {openVersionMenu ? (
                        <div className="video-project-version-menu" id="video-project-version-menu" role="menu">
                          {project.versions?.map((version) => (
                            <div className="video-project-version-option" key={version.id}>
                              <button aria-current={version.id === project.activeVersionId ? "page" : undefined} className={version.id === project.activeVersionId ? "is-active" : ""} onClick={() => selectVersion(version.id)} role="menuitem" type="button">
                                <strong>{version.name}</strong>
                                <span>{version.id === project.currentVersionId ? "当前采用" : version.note || "草稿版本"}</span>
                              </button>
                              {version.id !== project.currentVersionId ? (
                                <button className="video-project-version-adopt" disabled={versionSaving} onClick={() => void adoptVersion(version.id)} role="menuitem" type="button">
                                  设为当前采用
                                </button>
                              ) : null}
                            </div>
                          ))}
                          <button className="video-project-version-create" onClick={(event) => openVersionCreator(event.currentTarget)} role="menuitem" type="button">
                            新建版本
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <p>{project.brief}</p>
                </div>
                {scriptOutline.length ? (
                  <section aria-labelledby="video-project-script-outline-heading" className="video-project-script-outline">
                    <div>
                      <p className="eyebrow">STORY BEATS</p>
                      <h2 id="video-project-script-outline-heading">脚本梗概</h2>
                    </div>
                    <ol>
                      {scriptOutline.map((shot) => (
                        <li key={shot.id}>
                          <span>{String(shot.order).padStart(2, "0")}</span>
                          <div>
                            <header>
                              <strong>{shot.title}</strong>
                              <small>{shot.durationSec} 秒</small>
                            </header>
                            <p>{shot.summary}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                ) : null}
                <dl>
                  <div>
                    <dt>画幅比例</dt>
                    <dd>{project.aspectRatio}</dd>
                  </div>
                  <div>
                    <dt>目标时长</dt>
                    <dd>{project.targetDurationSec} 秒</dd>
                  </div>
                  <div>
                    <dt>镜头数量</dt>
                    <dd>{project.shots.length} 个</dd>
                  </div>
                  <div>
                    <dt>关键帧</dt>
                    <dd>{frameCount} 张</dd>
                  </div>
                </dl>
              </section>
              <section aria-label="项目成片" className="video-project-output" ref={outputSectionRef}>
                <div className="video-project-output-actions">
                  <button aria-label={project.outputVideo ? "替换项目成片" : "上传项目成片"} className="video-project-output-action" data-tooltip={project.outputVideo ? "替换视频" : "上传视频"} onClick={(event) => openOutputUploader(event.currentTarget)} type="button">
                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                      <path d="M12 16V4m0 0-4 4m4-4 4 4M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                    </svg>
                  </button>
                  {project.outputVideo ? (
                    <button
                      aria-label="删除项目成片"
                      className="video-project-output-action is-danger"
                      data-tooltip="删除视频"
                      disabled={outputDeleteSaving}
                      onClick={(event) => {
                        outputDeleteTriggerRef.current = event.currentTarget;
                        setPendingOutputDelete(true);
                      }}
                      type="button"
                    >
                      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                        <path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                      </svg>
                    </button>
                  ) : null}
                </div>
                {project.outputVideo ? (
                  <video
                    className="video-project-output-media"
                    controls
                    key={project.outputVideo.id}
                    onLoadedMetadata={(event) => {
                      const { videoHeight, videoWidth } = event.currentTarget;
                      if (videoWidth && videoHeight) setOutputAspectRatio({ identity: outputIdentity, value: `${videoWidth} / ${videoHeight}` });
                    }}
                    preload="metadata"
                    poster={projectCoverFrame ? frameFileUrl(projectCoverFrame.shot.id, projectCoverFrame.frame.id) : undefined}
                    src={`/api/video-projects/${project.id}/output/file${versionQuery}`}
                    style={outputAspectRatio?.identity === outputIdentity ? { aspectRatio: outputAspectRatio.value } : undefined}
                  >
                    你的浏览器不支持项目成片播放。
                  </video>
                ) : (
                  <div className={`video-project-output-empty video-project-output-media--${project.aspectRatio === "9:16" ? "portrait" : project.aspectRatio === "16:9" ? "landscape" : "square"}`}>{projectCoverFrame ? <img alt="项目首张关键帧" src={frameFileUrl(projectCoverFrame.shot.id, projectCoverFrame.frame.id)} /> : null}</div>
                )}
              </section>
            </div>
          </article>
  );
}
