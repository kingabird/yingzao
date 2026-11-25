"use client";

import type { RefObject } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import type { VideoProject } from "@/lib/video-projects";

export default function VideoProjectDeleteDialog({ project, pending, onCancel, onConfirm, returnFocusRef }: {
  project: Pick<VideoProject, "title" | "deleting"> | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  return <ConfirmationDialog
    confirmLabel={project?.deleting ? "重试删除" : "删除项目"}
    description={project ? `将永久删除“${project.title}”的所有版本、分镜和系统保存的项目媒体副本。关联的提示词、数字资产及来源文件会保留。` : ""}
    onCancel={onCancel}
    onConfirm={onConfirm}
    open={Boolean(project)}
    pending={pending}
    returnFocusRef={returnFocusRef}
    title="删除视频项目？"
  />;
}
