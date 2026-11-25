"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { VideoProject } from "@/lib/video-projects";
import { adoptVideoVersion, createVideoVersion, revealVideoProjectFolder } from "@/lib/video-workspace-api";

export function useVideoProjectVersions({
  project,
  setProject,
  setMessage,
  setDialogError,
}: {
  project: VideoProject;
  setProject: Dispatch<SetStateAction<VideoProject>>;
  setMessage: (message: string) => void;
  setDialogError: (message: string) => void;
}) {
  const [openVersionMenu, setOpenVersionMenu] = useState(false);
  const [openProjectMenu, setOpenProjectMenu] = useState(false);
  const [openingProjectFolder, setOpeningProjectFolder] = useState(false);
  const [versionName, setVersionName] = useState("");
  const [versionNote, setVersionNote] = useState("");
  const [versionSaving, setVersionSaving] = useState(false);
  const versionMenuRef = useRef<HTMLDivElement | null>(null);
  const versionMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const projectMenuTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!openVersionMenu) return;
    function closeMenu(event: PointerEvent) {
      if (!versionMenuRef.current?.contains(event.target as Node)) setOpenVersionMenu(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenVersionMenu(false);
        versionMenuTriggerRef.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openVersionMenu]);

  useEffect(() => {
    if (!openProjectMenu) return;
    function closeMenu(event: PointerEvent) {
      if (!projectMenuRef.current?.contains(event.target as Node)) setOpenProjectMenu(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenProjectMenu(false);
        projectMenuTriggerRef.current?.focus({ preventScroll: true });
        return;
      }
      if (event.key === "Tab") {
        setOpenProjectMenu(false);
        return;
      }
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        const items = Array.from(projectMenuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") || []);
        if (!items.length) return;
        event.preventDefault();
        const index = items.findIndex((item) => item === document.activeElement);
        const nextIndex = event.key === "Home" ? 0
          : event.key === "End" ? items.length - 1
          : event.key === "ArrowUp" ? (index <= 0 ? items.length - 1 : index - 1)
          : (index + 1) % items.length;
        items[nextIndex].focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openProjectMenu]);

  function resetVersionDraft() {
    setVersionName("");
    setVersionNote("");
  }

  function selectVersion(versionId: string) {
    if (versionId === project.activeVersionId) {
      setOpenVersionMenu(false);
      return;
    }
    window.location.assign(`/videos/${project.slug}?version=${encodeURIComponent(versionId)}`);
  }

  async function adoptVersion(versionId: string) {
    setVersionSaving(true);
    setMessage("");
    try {
      const result = await adoptVideoVersion(project.id, versionId);
      setProject(result);
      setOpenVersionMenu(false);
      setMessage("已设为当前采用版本。");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "无法设为当前采用版本");
    } finally {
      setVersionSaving(false);
    }
  }

  async function createVersion() {
    setVersionSaving(true);
    setDialogError("");
    try {
      const result = await createVideoVersion(project.id, {
        fromVersionId: project.activeVersionId,
        name: versionName,
        note: versionNote,
      });
      window.location.assign(`/videos/${project.slug}?version=${encodeURIComponent(result.activeVersionId || "")}`);
    } catch (reason) {
      setDialogError(reason instanceof Error ? reason.message : "无法新建版本");
      setVersionSaving(false);
    }
  }

  async function openProjectFolder() {
    setOpeningProjectFolder(true);
    setMessage("");
    try {
      const result = await revealVideoProjectFolder(project.id);
      if (!result.opened) throw new Error("无法打开项目文件夹");
      setOpenProjectMenu(false);
      setMessage("已在 Finder 中打开项目文件夹。");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "无法打开项目文件夹");
    } finally {
      setOpeningProjectFolder(false);
    }
  }

  return {
    openVersionMenu,
    setOpenVersionMenu,
    openProjectMenu,
    setOpenProjectMenu,
    openingProjectFolder,
    versionName,
    setVersionName,
    versionNote,
    setVersionNote,
    versionSaving,
    versionMenuRef,
    versionMenuTriggerRef,
    projectMenuRef,
    projectMenuTriggerRef,
    resetVersionDraft,
    selectVersion,
    adoptVersion,
    createVersion,
    openProjectFolder,
  };
}
