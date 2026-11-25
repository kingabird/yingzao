"use client";

import LocalOnly from "@/app/components/local-features";
import { ApiClientError } from "@/lib/api-client";
import { deleteVideoProjectRecord, setVideoProjectArchive } from "@/lib/video-workspace-api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import VideoStageNavigation from "./video-stage-navigation";
import type { useVideoProjectEditor } from "./use-video-project-editor";
import VideoProjectDeleteDialog from "./video-project-delete-dialog";
import VideoProjectDialogs from "./video-project-dialogs";
import PackageReviewStages from "./workspace/package-review-stages";
import ProjectContextRail from "./workspace/project-context-rail";
import ProjectOverviewStage from "./workspace/project-overview-stage";
import StoryboardStage from "./workspace/storyboard-stage";

export default function VideoProjectWorkspaceView({ controller }: { controller: ReturnType<typeof useVideoProjectEditor> }) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lifecyclePending, setLifecyclePending] = useState(false);
  const [lifecycleError, setLifecycleError] = useState("");
  const {
    currentStageId, message, openProjectFolder, openProjectMenu, openingProjectFolder, project,
    projectMenuRef, projectMenuTriggerRef, projectStatus, setOpenProjectMenu, setProject, stages,
  } = controller;
  const statusLabel = project.deleting ? "删除未完成" : project.archivedAt ? "已归档" : projectStatus.label;

  function closeProjectMenu() {
    setOpenProjectMenu(false);
    projectMenuTriggerRef.current?.focus({ preventScroll: true });
  }

  async function changeLifecycle(action: "archive" | "delete") {
    if (lifecyclePending) return;
    setLifecyclePending(true);
    setLifecycleError("");
    try {
      if (action === "archive") {
        const { archivedAt, updatedAt } = await setVideoProjectArchive(project.id, !project.archivedAt);
        setProject((current) => ({ ...current, archivedAt, updatedAt }));
      } else {
        await deleteVideoProjectRecord(project.id);
        router.replace("/videos");
        router.refresh();
      }
    } catch (reason) {
      if (reason instanceof ApiClientError && reason.code === "video_project_cleanup_pending") {
        setProject((current) => ({ ...current, deleting: true }));
      }
      setLifecycleError(reason instanceof Error ? reason.message : "无法更新视频项目");
    } finally {
      setConfirmDelete(false);
      setLifecyclePending(false);
    }
  }

  return (
    <main className="video-project-workspace">
      <header className="video-project-topbar">
        <nav aria-label="面包屑" className="video-project-breadcrumb">
          <Link href="/">映造</Link><span>/</span><Link href="/videos">视频</Link><span>/</span><strong>{project.title}</strong>
        </nav>
        <div className="video-project-management" ref={projectMenuRef}>
          <button
            aria-controls="video-project-management-menu"
            aria-expanded={openProjectMenu}
            aria-haspopup="menu"
            aria-label={`项目管理 · ${statusLabel}`}
            className="video-project-state"
            onClick={(event) => {
              projectMenuTriggerRef.current = event.currentTarget;
              setOpenProjectMenu((current) => !current);
            }}
            type="button"
          >
            <span>{statusLabel}</span>
            <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
          </button>
          {openProjectMenu ? (
            <div className="video-project-management-menu" id="video-project-management-menu" role="menu">
              <div className="video-project-management-status"><strong>{statusLabel}</strong>
                <p>{project.deleting ? "可重试完成项目清理。" : project.archivedAt ? "恢复后回到当前项目列表。" : projectStatus.detail}</p>
              </div>
              <LocalOnly><button disabled={openingProjectFolder || lifecyclePending || project.deleting} onClick={() => void openProjectFolder()} role="menuitem" type="button">
                <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l1.6 2H19A1.5 1.5 0 0 1 20.5 8.5v9A1.5 1.5 0 0 1 19 19H5A1.5 1.5 0 0 1 3.5 17.5v-11Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" /></svg>
                {openingProjectFolder ? "打开中…" : "打开项目文件夹"}
              </button></LocalOnly>
              {!project.deleting ? <button disabled={lifecyclePending} onClick={() => {
                closeProjectMenu();
                void changeLifecycle("archive");
              }} role="menuitem" type="button">
                <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d={project.archivedAt ? "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2" : "M4 5h16v4H4zm2 4v10h12V9m-8 4h4"} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
                {project.archivedAt ? "恢复项目" : "归档项目"}
              </button> : null}
              <button className="video-project-menu-delete" disabled={lifecyclePending} onClick={() => {
                closeProjectMenu();
                setLifecycleError("");
                setConfirmDelete(true);
              }} role="menuitem" type="button">
                <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
                {project.deleting ? "重试删除" : "删除项目"}
              </button>
            </div>
          ) : null}
        </div>
      </header>
      {message ? <p aria-live="polite" className="video-workbench-message">{message}</p> : null}
      {lifecycleError ? <p className="video-form-error" role="alert">{lifecycleError}</p> : null}
      <div className="video-project-grid">
        <VideoStageNavigation currentStageId={currentStageId} stages={stages} />
        <div className="video-stage-canvas">
          <ProjectOverviewStage controller={controller} />
          <StoryboardStage controller={controller} />
          <PackageReviewStages controller={controller} />
        </div>
        <ProjectContextRail controller={controller} />
      </div>
      <VideoProjectDialogs controller={controller} />
      <VideoProjectDeleteDialog
        project={confirmDelete ? project : null}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void changeLifecycle("delete")}
        pending={lifecyclePending}
        returnFocusRef={projectMenuTriggerRef}
      />
    </main>
  );
}
