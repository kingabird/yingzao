"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { VideoProject, VideoScene, VideoShot } from "@/lib/video-projects";
import { extractVideoShotImagePrompt } from "@/lib/video-shot-prompts";
import type { VideoShotDraft } from "@/lib/video-shot-drafts";

export type VideoProjectDialog =
  | { kind: "project" }
  | { kind: "version-create" }
  | { kind: "scene"; sceneId: string }
  | { kind: "shot"; shotId: string }
  | { kind: "frame-upload"; shotId: string }
  | { kind: "output-upload" }
  | null;

function createShot(order: number, sceneId: string): VideoShot {
  return {
    id: globalThis.crypto?.randomUUID?.() || `shot-${Date.now()}`,
    order,
    sceneId,
    title: `镜头 ${String(order).padStart(2, "0")}`,
    durationSec: 3,
    purpose: "",
    actionEmotion: "",
    camera: "",
    sound: "",
    prompt: "",
    negativePrompt: "",
    frames: [],
  };
}

function createScene(order: number): VideoScene {
  return {
    id: globalThis.crypto?.randomUUID?.() || `scene-${Date.now()}`,
    order,
    title: `场 ${String(order).padStart(2, "0")}`,
    setting: "",
    timeOfDay: "",
  };
}

export function useVideoProjectDialogs({
  project,
  setDialogError,
  resetFrameUpload,
  resetOutputUpload,
  resetVersionDraft,
  closeVersionMenu,
}: {
  project: VideoProject;
  setDialogError: (message: string) => void;
  resetFrameUpload: () => void;
  resetOutputUpload: () => void;
  resetVersionDraft: () => void;
  closeVersionMenu: () => void;
}) {
  const [activeSceneId, setActiveSceneId] = useState<string | null>(project.scenes[0]?.id || null);
  const [dialog, setDialog] = useState<VideoProjectDialog>(null);
  const [shotDraft, setShotDraft] = useState<VideoShotDraft | null>(null);
  const [sceneDraft, setSceneDraft] = useState<{ isNew: boolean; scene: VideoScene } | null>(null);
  const [lastSavedShotId, setLastSavedShotId] = useState<string | null>(null);
  const [previewFrameId, setPreviewFrameId] = useState<string | null>(null);
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const [openShotMenuId, setOpenShotMenuId] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);
  const framePreviewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const shotMenuRef = useRef<HTMLDivElement | null>(null);
  const shotMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const documentDialogTriggerRef = useRef<HTMLButtonElement | null>(null);

  const editingShot = dialog?.kind === "shot" && shotDraft?.shot.id === dialog.shotId ? shotDraft.shot : null;
  const editingScene = dialog?.kind === "scene" && sceneDraft?.scene.id === dialog.sceneId ? sceneDraft.scene : null;
  const uploadingShot = dialog?.kind === "frame-upload" ? project.shots.find((shot) => shot.id === dialog.shotId) || null : null;
  const selectedDocument = project.documents?.find((document) => document.id === openDocumentId) || null;

  useEffect(() => {
    if (!openShotMenuId) return;
    function closeMenu(event: PointerEvent) {
      if (!shotMenuRef.current?.contains(event.target as Node)) setOpenShotMenuId(null);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenShotMenuId(null);
        shotMenuTriggerRef.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openShotMenuId]);

  const closeDialog = useCallback(() => {
    const returnTarget = returnFocusRef.current;
    setDialog(null);
    setShotDraft(null);
    setSceneDraft(null);
    setDialogError("");
    resetFrameUpload();
    resetOutputUpload();
    resetVersionDraft();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (returnTarget?.isConnected) returnTarget.focus({ preventScroll: true });
      });
    });
  }, [resetFrameUpload, resetOutputUpload, resetVersionDraft, setDialogError]);

  function openProjectEditor(trigger: HTMLButtonElement) {
    returnFocusRef.current = trigger;
    setDialogError("");
    setDialog({ kind: "project" });
  }

  function openVersionCreator(trigger: HTMLButtonElement) {
    returnFocusRef.current = trigger;
    closeVersionMenu();
    setDialogError("");
    resetVersionDraft();
    setDialog({ kind: "version-create" });
  }

  function openShotEditor(shotId: string, trigger: HTMLButtonElement, returnTarget = trigger) {
    const shot = project.shots.find((item) => item.id === shotId);
    if (!shot) return;
    returnFocusRef.current = returnTarget;
    setOpenShotMenuId(null);
    setDialogError("");
    setShotDraft({
      isNew: false,
      insertionIndex: project.shots.findIndex((item) => item.id === shotId),
      shot: { ...shot, prompt: extractVideoShotImagePrompt(shot.prompt) },
    });
    setDialog({ kind: "shot", shotId });
  }

  function openFrameUploader(shotId: string, trigger: HTMLButtonElement, returnTarget = trigger) {
    returnFocusRef.current = returnTarget;
    setOpenShotMenuId(null);
    setDialogError("");
    resetFrameUpload();
    setDialog({ kind: "frame-upload", shotId });
  }

  function openOutputUploader(trigger: HTMLButtonElement) {
    returnFocusRef.current = trigger;
    resetOutputUpload();
    setDialog({ kind: "output-upload" });
  }

  function addShot(trigger: HTMLButtonElement, afterShotId?: string, returnTarget = trigger) {
    const originatingIndex = afterShotId ? project.shots.findIndex((shot) => shot.id === afterShotId) : project.shots.length - 1;
    const insertionIndex = originatingIndex < 0 ? project.shots.length : originatingIndex + 1;
    const sceneId = afterShotId ? project.shots.find((shot) => shot.id === afterShotId)?.sceneId : project.scenes.at(-1)?.id;
    if (!sceneId) return;
    const shot = createShot(insertionIndex + 1, sceneId);
    returnFocusRef.current = returnTarget;
    setOpenShotMenuId(null);
    setDialogError("");
    setShotDraft({ isNew: true, insertionIndex, shot });
    setDialog({ kind: "shot", shotId: shot.id });
  }

  function openSceneEditor(sceneId: string, trigger: HTMLButtonElement) {
    const scene = project.scenes.find((item) => item.id === sceneId);
    if (!scene) return;
    returnFocusRef.current = trigger;
    setDialogError("");
    setSceneDraft({ isNew: false, scene: { ...scene } });
    setDialog({ kind: "scene", sceneId });
  }

  function addScene(trigger: HTMLButtonElement) {
    const scene = createScene(project.scenes.length + 1);
    returnFocusRef.current = trigger;
    setDialogError("");
    setSceneDraft({ isNew: true, scene });
    setDialog({ kind: "scene", sceneId: scene.id });
  }

  return {
    activeSceneId,
    setActiveSceneId,
    dialog,
    setDialog,
    shotDraft,
    setShotDraft,
    sceneDraft,
    setSceneDraft,
    lastSavedShotId,
    setLastSavedShotId,
    previewFrameId,
    setPreviewFrameId,
    openDocumentId,
    setOpenDocumentId,
    openShotMenuId,
    setOpenShotMenuId,
    returnFocusRef,
    framePreviewTriggerRef,
    shotMenuRef,
    shotMenuTriggerRef,
    documentDialogTriggerRef,
    editingShot,
    editingScene,
    uploadingShot,
    selectedDocument,
    closeDialog,
    openProjectEditor,
    openVersionCreator,
    openShotEditor,
    openFrameUploader,
    openOutputUploader,
    addShot,
    openSceneEditor,
    addScene,
  };
}
