"use client";
/* eslint-disable @next/next/no-img-element -- project-local document images are served by API routes. */

import { type FormEvent } from "react";
import CloseButton from "@/app/components/close-button";
import ConfirmationDialog from "../components/confirmation-dialog";
import DialogSurface from "../components/dialog-surface";
import ImagePreviewDialog from "../components/image-preview-dialog";
import MultiImageDropzone from "../components/multi-image-dropzone";
import { DigitalAssetAssociationDialog, PromptAssociationDialog } from "./video-project-association-dialogs";
import type { useVideoProjectEditor } from "./use-video-project-editor";

export default function VideoProjectDialogs({ controller }: { controller: ReturnType<typeof useVideoProjectEditor> }) {
  const { assetAssociationTriggerRef, associationDialog, availableAssets, closeDialog, createVersion, deleteFrame,
deleteProjectOutput, dialog, dialogError, documentDialogTriggerRef, documentImageUrl, editingScene, editingShot,
explicitPromptIds, frameActionSaving, framePreview, framePreviewTriggerRef, frameUploads,
frameUploadError, frameUploadProgress, outputDeleteSaving, outputDeleteTriggerRef, outputDropActive, outputUpload, outputUploadError,
outputUploadSaving, pendingFrameDelete, pendingOutputDelete, project, setProject, activeVersion, promptAssociationTriggerRef, promptOptions,
returnFocusRef, saveAssetAssociation, saveProject, savePromptAssociation, saveScene, saveShot, saving, sceneDraft,
selectFrameUploads, selectOutputUpload, selectedDocument, setAssociationDialog,
setOpenDocumentId, setOutputDropActive, setPendingFrameDeleteId, setPendingOutputDelete, setPreviewFrameId,
setSceneDraft, setShotDraft, setVersionName, setVersionNote, shotDraft, uploadFrame, uploadProjectOutput,
uploadingShot, versionName, versionNote, versionSaving } = controller;
  return (
    <>
      <DialogSurface dismissible className="video-document-dialog" describedBy="video-document-description" labelledBy="video-document-title" onRequestClose={() => setOpenDocumentId(null)} open={Boolean(selectedDocument)} returnFocusRef={documentDialogTriggerRef} size="wide">
        {selectedDocument ? (
          <article className="video-document-reader">
            <header>
              <div>
                <p className="eyebrow">PROJECT DOCUMENT</p>
                <h2 id="video-document-title">{selectedDocument.title}</h2>
              </div>
              <button aria-label="关闭文档" className="video-document-close" onClick={() => setOpenDocumentId(null)} type="button">
                <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
                </svg>
              </button>
            </header>
            <p className="sr-only" id="video-document-description">阅读项目文档：{selectedDocument.title}</p>
            <div className="video-document-copy">
              {selectedDocument.body.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 16)}`}>{paragraph}</p>)}
            </div>
            {selectedDocument.images.length ? (
              <div className="video-document-images" aria-label="文档图片">
                {selectedDocument.images.map((image) => (
                  <figure key={image.id}>
                    <img alt={`${selectedDocument.title}：${image.label}`} src={documentImageUrl(selectedDocument.id, image.id)} />
                    <figcaption>{image.label}</figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
          </article>
        ) : null}
      </DialogSurface>
      {dialog ? (
        <DialogSurface
          className={`video-dialog-surface${dialog.kind === "frame-upload" || dialog.kind === "output-upload" ? " video-upload-dialog-surface" : ""}`}
          describedBy="video-dialog-description"
          labelledBy="video-dialog-title"
          onRequestClose={() => {
            if (!saving && !frameActionSaving && !outputUploadSaving && !versionSaving) closeDialog();
          }}
          open
          returnFocusRef={returnFocusRef}
          size={dialog.kind === "frame-upload" || dialog.kind === "output-upload" || dialog.kind === "version-create" ? "standard" : "wide"}
        >
          {dialog.kind === "project" ? (
            <form
              className="video-shot-dialog"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void saveProject(project, true, true);
              }}
            >
              <DialogHeader close={closeDialog} pending={saving} eyebrow="EDIT PROJECT" title="编辑项目" description="项目名称与项目提示词会作为本地草稿保存。" />
              {dialogError ? (
                <p className="video-form-error" role="alert">
                  {dialogError}
                </p>
              ) : null}
              <label>
                项目名称
                <input required value={project.title} onChange={(event) => setProject({ ...project, title: event.target.value })} />
              </label>
              <label>
                项目提示词
                <textarea required rows={8} value={project.brief} onChange={(event) => setProject({ ...project, brief: event.target.value })} />
              </label>
              <DialogActions close={closeDialog} saving={saving} label="保存项目" />
            </form>
          ) : dialog.kind === "version-create" ? (
            <form
              className="video-shot-dialog"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void createVersion();
              }}
            >
              <DialogHeader close={closeDialog} pending={versionSaving} eyebrow="NEW VERSION" title="新建版本" description="从当前版本复制脚本和关键帧引用；新的成片独立保存，后续编辑不会影响来源版本。" />
              {dialogError ? (
                <p className="video-form-error" role="alert">
                  {dialogError}
                </p>
              ) : null}
              <label>
                版本名称
                <input autoFocus placeholder={`例如：${activeVersion?.name || "版本 A"} · 备选`} value={versionName} onChange={(event) => setVersionName(event.target.value)} />
              </label>
              <label>
                尝试说明（可选）
                <textarea placeholder="例如：调整第二段的情绪节奏" rows={4} value={versionNote} onChange={(event) => setVersionNote(event.target.value)} />
              </label>
              <DialogActions close={closeDialog} saving={versionSaving} label="创建版本" savingLabel="创建中…" />
            </form>
          ) : editingScene ? (
            <form
              className="video-shot-dialog"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void saveScene();
              }}
            >
              <DialogHeader close={closeDialog} pending={saving} eyebrow={`${sceneDraft?.isNew ? "ADD" : "EDIT"} SCENE ${String(editingScene.order).padStart(2, "0")}`} title={sceneDraft?.isNew ? "添加场次" : "编辑场次"} description="场次用于组织同一叙事地点和时间下的镜头；它只属于当前项目版本。" />
              {dialogError ? <p className="video-form-error" role="alert">{dialogError}</p> : null}
              <label>
                场次名称
                <input required value={editingScene.title} onChange={(event) => setSceneDraft((current) => current ? { ...current, scene: { ...current.scene, title: event.target.value } } : current)} />
              </label>
              <label>
                场景 / 地点（可选）
                <input value={editingScene.setting} onChange={(event) => setSceneDraft((current) => current ? { ...current, scene: { ...current.scene, setting: event.target.value } } : current)} />
              </label>
              <label>
                时间（可选）
                <input placeholder="例如：夜、清晨、雨后" value={editingScene.timeOfDay} onChange={(event) => setSceneDraft((current) => current ? { ...current, scene: { ...current.scene, timeOfDay: event.target.value } } : current)} />
              </label>
              <DialogActions close={closeDialog} saving={saving} label={sceneDraft?.isNew ? "添加场次" : "保存场次"} />
            </form>
          ) : dialog.kind === "output-upload" ? (
            <form
              className="video-shot-dialog video-frame-upload-dialog"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void uploadProjectOutput();
              }}
            >
              <DialogHeader close={closeDialog} pending={outputUploadSaving} eyebrow="UPLOAD PROJECT OUTPUT" title={project.outputVideo ? "替换项目成片" : "上传项目成片"} description="视频会复制为这个项目的独立成片副本；不会影响原始文件、关键帧或提示词结果。" />
              <label
                className={`video-frame-upload-dropzone${outputDropActive ? " is-dragging" : ""}`}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setOutputDropActive(true);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={() => setOutputDropActive(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setOutputDropActive(false);
                  selectOutputUpload(event.dataTransfer.files.item(0));
                }}
              >
                <input accept="video/mp4,video/webm,video/quicktime" aria-label="选择项目成片视频" type="file" onChange={(event) => selectOutputUpload(event.target.files?.item(0))} />
                <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                  <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
                </svg>
                <strong>{outputUpload ? outputUpload.name : "拖拽视频到这里，或点击选择"}</strong>
                <span>{outputUpload ? `${(outputUpload.size / 1024 / 1024).toFixed(1)} MB · 将作为项目成片保存` : "支持 MP4、WebM、MOV，最大 500MB"}</span>
              </label>
              {outputUploadError ? (
                <p className="video-frame-upload-error" role="alert">
                  {outputUploadError}
                </p>
              ) : null}
              <DialogActions close={closeDialog} saving={outputUploadSaving} label={project.outputVideo ? "替换视频" : "上传视频"} savingLabel="上传中…" />
            </form>
          ) : dialog.kind === "frame-upload" && uploadingShot ? (
            <form
              className="video-shot-dialog video-frame-upload-dialog"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void uploadFrame();
              }}
            >
              <DialogHeader close={closeDialog} pending={frameActionSaving} eyebrow={`ADD FRAMES · SHOT ${String(uploadingShot.order).padStart(2, "0")}`} title="添加关键帧" description="可一次添加多张图片，按选择顺序保存为当前镜头的独立快照。" />
              <MultiImageDropzone disabled={frameActionSaving} files={frameUploads} onFilesChange={selectFrameUploads} />
              <p className="video-frame-upload-status" role="status">
                {frameActionSaving && frameUploadProgress
                  ? `正在添加图片：${frameUploadProgress.completed} / ${frameUploadProgress.total}`
                  : `已选择 ${frameUploads.length} 张图片。`}
              </p>
              {frameUploadError ? (
                <p className="video-frame-upload-error" role="alert">
                  {frameUploadError}
                </p>
              ) : null}
              <DialogActions close={closeDialog} saving={frameActionSaving} disabled={!frameUploads.length} label={frameUploads.length ? `添加 ${frameUploads.length} 张图片` : "添加图片"} savingLabel="添加中…" />
            </form>
          ) : editingShot ? (
            <form
              className="video-shot-dialog"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void saveShot();
              }}
            >
              <DialogHeader close={closeDialog} pending={saving} eyebrow={`${shotDraft?.isNew ? "ADD" : "EDIT"} SHOT ${String(editingShot.order).padStart(2, "0")}`} title={shotDraft?.isNew ? "添加镜头" : "编辑镜头"} description="分别维护画面、叙事、动作、镜头、声音与避免项；保存时不会清空其他字段。" />
              {dialogError ? (
                <p className="video-form-error" role="alert">
                  {dialogError}
                </p>
              ) : null}
              <label>
                镜头标题
                <input
                  required
                  value={editingShot.title}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              title: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <fieldset className="video-shot-scene-picker">
                <legend>所属场次</legend>
                <div role="radiogroup" aria-label="所属场次">
                  {project.scenes.map((scene) => (
                    <button
                      aria-checked={editingShot.sceneId === scene.id}
                      className={editingShot.sceneId === scene.id ? "is-selected" : ""}
                      key={scene.id}
                      onClick={() => setShotDraft((current) => current ? { ...current, shot: { ...current.shot, sceneId: scene.id } } : current)}
                      role="radio"
                      type="button"
                    >
                      场 {String(scene.order).padStart(2, "0")} · {scene.title}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label>
                镜头提示词
                <textarea
                  required
                  rows={14}
                  value={editingShot.prompt}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              prompt: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <label>
                叙事目的
                <textarea
                  rows={3}
                  value={editingShot.purpose}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              purpose: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <label>
                动作与情绪
                <textarea
                  rows={3}
                  value={editingShot.actionEmotion}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              actionEmotion: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <label>
                镜头语言
                <textarea
                  rows={3}
                  value={editingShot.camera}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              camera: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <label>
                声音提示
                <textarea
                  rows={3}
                  value={editingShot.sound}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              sound: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <label>
                避免
                <textarea
                  rows={3}
                  value={editingShot.negativePrompt}
                  onChange={(event) =>
                    setShotDraft((current) =>
                      current
                        ? {
                            ...current,
                            shot: {
                              ...current.shot,
                              negativePrompt: event.target.value,
                            },
                          }
                        : current,
                    )
                  }
                />
              </label>
              <DialogActions close={closeDialog} saving={saving} label={shotDraft?.isNew ? "添加镜头" : "保存镜头"} />
            </form>
          ) : null}
        </DialogSurface>
      ) : null}
      {associationDialog === "prompt" ? <PromptAssociationDialog explicitIds={explicitPromptIds} onClose={() => setAssociationDialog(null)} onSaved={savePromptAssociation} options={promptOptions} projectId={project.id} returnFocusRef={promptAssociationTriggerRef} /> : null}
      {associationDialog === "asset" ? <DigitalAssetAssociationDialog onClose={() => setAssociationDialog(null)} onSaved={saveAssetAssociation} options={availableAssets} projectId={project.id} returnFocusRef={assetAssociationTriggerRef} /> : null}
      <ImagePreviewDialog onActiveChange={setPreviewFrameId} onClose={() => setPreviewFrameId(null)} preview={framePreview} returnFocusRef={framePreviewTriggerRef} />
      <ConfirmationDialog
        confirmLabel="删除关键帧"
        description="这会永久删除此视频项目内的关键帧副本；原始数字资产、提示词结果和本机来源图片不会被修改。"
        onCancel={() => setPendingFrameDeleteId(null)}
        onConfirm={() => {
          if (pendingFrameDelete) void deleteFrame(pendingFrameDelete.shot.id, pendingFrameDelete.frame.id);
        }}
        open={Boolean(pendingFrameDelete)}
        pending={frameActionSaving}
        title={`删除“${pendingFrameDelete?.frame.label || "这张关键帧"}”？`}
      />
      <ConfirmationDialog
        confirmLabel="删除项目成片"
        description="这会永久删除此项目内保存的成片副本；原始视频、关键帧和提示词结果不会被修改。"
        onCancel={() => setPendingOutputDelete(false)}
        onConfirm={() => {
          void deleteProjectOutput();
        }}
        open={pendingOutputDelete}
        pending={outputDeleteSaving}
        returnFocusRef={outputDeleteTriggerRef}
        title="删除项目成片？"
      />
    </>
  );
}

function DialogHeader({ close, pending, eyebrow, title, description }: { close: () => void; pending: boolean; eyebrow: string; title: string; description: string }) {
  return (
    <div className="video-form-head">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 id="video-dialog-title">{title}</h2>
        <p id="video-dialog-description">{description}</p>
      </div>
      <CloseButton aria-label="关闭编辑弹框" className="video-dialog-close" data-dialog-initial-focus disabled={pending} onClick={close} />
    </div>
  );
}
function DialogActions({ close, saving, disabled = false, label, savingLabel = "保存中…" }: { close: () => void; saving: boolean; disabled?: boolean; label: string; savingLabel?: string }) {
  return (
    <div className="video-form-actions">
      <button disabled={saving} onClick={close} type="button">
        取消
      </button>
      <button disabled={saving || disabled} type="submit">
        {saving ? savingLabel : label}
      </button>
    </div>
  );
}
