"use client";

import { useCallback, useMemo, useState } from "react";
import type { ImagePreviewItem } from "../components/image-preview-dialog";
import type { VideoProject } from "@/lib/video-projects";
import type {
  VideoDigitalAssetAssociationOption,
  VideoPromptAssociationOption,
  VideoRelatedDigitalAsset,
  VideoRelatedPrompt,
} from "@/lib/video-project-associations";
import { composeVideoShotPrompt, normalizeVideoShotPrompt } from "@/lib/video-shot-prompts";
import { applyVideoShotDraft } from "@/lib/video-shot-drafts";
import { groupVideoShotsByScene } from "@/lib/video-scenes";
import { getVideoPromptPackage, saveVideoProject } from "@/lib/video-workspace-api";
import type { VideoStageNavigationItem } from "./video-stage-navigation";
import { useVideoProjectAssociations } from "./use-video-project-associations";
import { useVideoProjectDialogs } from "./use-video-project-dialogs";
import { useVideoProjectMedia } from "./use-video-project-media";
import { useVideoProjectVersions } from "./use-video-project-versions";

function frameRole(role: VideoProject["shots"][number]["frames"][number]["role"]) {
  return role === "first-frame" ? "首帧" : role === "last-frame" ? "尾帧" : "参考帧";
}

function framePreviewId(shotId: string, frameId: string) {
  return `${shotId}:${frameId}`;
}

export function useVideoProjectEditor({
  initialProject,
  relatedPrompts,
  relatedAssets,
  promptOptions,
  assetOptions,
}: {
  initialProject: VideoProject;
  relatedPrompts: VideoRelatedPrompt[];
  relatedAssets: VideoRelatedDigitalAsset[];
  promptOptions: VideoPromptAssociationOption[];
  assetOptions: VideoDigitalAssetAssociationOption[];
}) {
  const [project, setProject] = useState(initialProject);
  const [message, setMessage] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [saving, setSaving] = useState(false);

  const associations = useVideoProjectAssociations({
    projectId: project.id,
    relatedPrompts,
    relatedAssets,
    assetOptions,
    setMessage,
  });
  const media = useVideoProjectMedia({ project, setProject, setMessage });
  const versions = useVideoProjectVersions({ project, setProject, setMessage, setDialogError });
  const dialogs = useVideoProjectDialogs({
    project,
    setDialogError,
    resetFrameUpload: media.resetFrameUpload,
    resetOutputUpload: media.resetOutputUpload,
    resetVersionDraft: versions.resetVersionDraft,
    closeVersionMenu: () => versions.setOpenVersionMenu(false),
  });
  const {
    activeSceneId,
    previewFrameId,
    shotDraft,
    sceneDraft,
    uploadingShot,
    closeDialog,
    setLastSavedShotId,
  } = dialogs;

  const review = useMemo(() => {
    const total = project.shots.reduce((sum, shot) => sum + Number(shot.durationSec || 0), 0);
    const issues: string[] = [];
    if (!project.shots.length) issues.push("尚未建立分镜。");
    if (project.shots.length && total !== project.targetDurationSec) {
      issues.push(`当前 ${total} 秒，目标为 ${project.targetDurationSec} 秒。`);
    }
    project.shots.forEach((shot) => {
      if (!composeVideoShotPrompt(shot)) issues.push(`镜头 ${shot.order} 缺少生成提示词。`);
      if (!shot.frames.length) issues.push(`镜头 ${shot.order} 尚未保存关键帧。`);
    });
    return { total, issues };
  }, [project]);
  const frameCount = project.shots.reduce((sum, shot) => sum + shot.frames.length, 0);
  const sceneGroups = useMemo(() => groupVideoShotsByScene(project.scenes, project.shots), [project.scenes, project.shots]);
  const activeSceneGroup = sceneGroups.find((group) => group.scene.id === activeSceneId) || sceneGroups[0] || null;
  const scriptOutline = project.shots.map((shot) => ({
    id: shot.id,
    order: shot.order,
    title: shot.title,
    durationSec: shot.durationSec,
    summary: shot.purpose || shot.actionEmotion || "待补充叙事目的。",
  }));
  const projectCoverFrame = project.shots.flatMap((shot) => shot.frames.map((frame) => ({ shot, frame })))[0];
  const projectStatus = !project.shots.length
    ? { label: "草稿", detail: "尚未建立分镜。" }
    : review.issues.length
      ? { label: "待完善", detail: `${review.issues.length} 项生成前审阅待补充。` }
      : project.outputVideo
        ? { label: "已出片", detail: "当前版本已有项目成片。" }
        : { label: "已就绪", detail: "分镜、时长和关键帧已通过审阅。" };
  const versionQuery = project.activeVersionId ? `?version=${encodeURIComponent(project.activeVersionId)}` : "";
  const outputIdentity = `${project.activeVersionId || ""}:${project.outputVideo?.id || ""}`;
  const activeVersion = project.versions?.find((version) => version.id === project.activeVersionId);
  const frameFileUrl = useCallback(
    (shotId: string, frameId: string) => `/api/video-projects/${project.id}/shots/${shotId}/frames/${frameId}/file${versionQuery}`,
    [project.id, versionQuery],
  );
  const documentImageUrl = (documentId: string, imageId: string) =>
    `/api/video-projects/${project.id}/documents/${documentId}/images/${imageId}/file`;
  const framePreviewItems = useMemo<ImagePreviewItem[]>(
    () =>
      project.shots.flatMap((shot) =>
        shot.frames.map((frame) => ({
          id: framePreviewId(shot.id, frame.id),
          alt: `${shot.title} · ${frameRole(frame.role)}：${frame.label}`,
          src: frameFileUrl(shot.id, frame.id),
        })),
      ),
    [frameFileUrl, project.shots],
  );
  const framePreview = previewFrameId
    ? { items: framePreviewItems, activeId: previewFrameId }
    : null;
  const stages = useMemo<VideoStageNavigationItem[]>(
    () => [
      {
        id: "overview",
        index: "01",
        title: "项目概览",
        meta: `${project.aspectRatio} · ${project.targetDurationSec} 秒`,
        state: "complete",
      },
      {
        id: "storyboard",
        index: "02",
        title: "分镜脚本",
        meta: `${project.shots.length} 个镜头 · ${frameCount} 帧`,
        state: project.shots.length && frameCount ? "complete" : "current",
      },
      {
        id: "package",
        index: "03",
        title: "提示词包",
        meta: "可复制与下载",
        state: project.shots.length ? "current" : "pending",
      },
      {
        id: "review",
        index: "04",
        title: "生成前审阅",
        meta: review.issues.length ? `${review.issues.length} 项待补充` : "已通过",
        state: review.issues.length ? "current" : "complete",
      },
    ],
    [frameCount, project.aspectRatio, project.shots.length, project.targetDurationSec, review.issues.length],
  );
  const currentStageId = stages.find((stage) => stage.state === "current")?.id || stages.at(-1)!.id;

  async function uploadFrame() {
    if (await media.submitFrameUpload(uploadingShot)) closeDialog();
  }

  async function uploadProjectOutput() {
    if (await media.submitProjectOutput()) closeDialog();
  }

  async function saveProject(projectToSave = project, closeAfter = false, reportInDialog = false) {
    setSaving(true);
    setMessage("");
    setDialogError("");
    try {
      const result = await saveVideoProject(project.id, {
        title: projectToSave.title,
        brief: projectToSave.brief,
        aspectRatio: projectToSave.aspectRatio,
        targetDurationSec: Number(projectToSave.targetDurationSec),
        scenes: projectToSave.scenes,
        shots: projectToSave.shots,
        versionId: project.activeVersionId,
      });
      setProject(result);
      setMessage("已保存本地草稿。");
      if (closeAfter) closeDialog();
      return true;
    } catch (reason) {
      const error = reason instanceof Error ? reason.message : "无法保存项目";
      if (reportInDialog) setDialogError(error);
      else setMessage(error);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function saveShot() {
    if (!shotDraft) return false;
    const savedShot = {
      ...shotDraft.shot,
      prompt: normalizeVideoShotPrompt(shotDraft.shot.prompt),
    };
    const saved = await saveProject(
      applyVideoShotDraft(project, { ...shotDraft, shot: savedShot }),
      true,
      true,
    );
    if (saved) setLastSavedShotId(savedShot.id);
    return saved;
  }

  async function saveScene() {
    if (!sceneDraft) return false;
    const scenes = sceneDraft.isNew
      ? [...project.scenes, sceneDraft.scene]
      : project.scenes.map((scene) => (scene.id === sceneDraft.scene.id ? sceneDraft.scene : scene));
    return saveProject(
      { ...project, scenes: scenes.map((scene, index) => ({ ...scene, order: index + 1 })) },
      true,
      true,
    );
  }

  async function copyPackage(download = false) {
    const value = await getVideoPromptPackage(project.id, project.activeVersionId || "");
    const text = JSON.stringify(value, null, 2);
    if (download) {
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.slug}-prompt-package.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage("已下载提示词包。");
      return;
    }
    await navigator.clipboard.writeText(text);
    setMessage("提示词包已复制到剪贴板。");
  }

  return {
    project,
    setProject,
    promptOptions,
    assetOptions,
    ...associations,
    ...dialogs,
    ...media,
    ...versions,
    message,
    dialogError,
    saving,
    review,
    frameCount,
    sceneGroups,
    activeSceneGroup,
    scriptOutline,
    projectCoverFrame,
    projectStatus,
    versionQuery,
    outputIdentity,
    activeVersion,
    frameFileUrl,
    documentImageUrl,
    framePreview,
    stages,
    currentStageId,
    uploadFrame,
    uploadProjectOutput,
    saveProject,
    saveShot,
    saveScene,
    copyPackage,
  };
}
