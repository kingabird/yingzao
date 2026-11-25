"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { VideoProject, VideoShot } from "@/lib/video-projects";
import { deleteVideoFrame, deleteVideoOutput, uploadVideoFrame, uploadVideoOutput } from "@/lib/video-workspace-api";

export function useVideoProjectMedia({
  project,
  setProject,
  setMessage,
}: {
  project: VideoProject;
  setProject: Dispatch<SetStateAction<VideoProject>>;
  setMessage: (message: string) => void;
}) {
  const [frameActionSaving, setFrameActionSaving] = useState(false);
  const [frameUploads, setFrameUploads] = useState<File[]>([]);
  const [frameUploadError, setFrameUploadError] = useState("");
  const [frameUploadProgress, setFrameUploadProgress] = useState<{ completed: number; total: number } | null>(null);
  const frameUploadLock = useRef(false);
  const [outputUpload, setOutputUpload] = useState<File | null>(null);
  const [outputUploadError, setOutputUploadError] = useState("");
  const [outputDropActive, setOutputDropActive] = useState(false);
  const [outputAspectRatio, setOutputAspectRatio] = useState<{ identity: string; value: string } | null>(null);
  const [outputHeight, setOutputHeight] = useState<number | null>(null);
  const [outputUploadSaving, setOutputUploadSaving] = useState(false);
  const [outputDeleteSaving, setOutputDeleteSaving] = useState(false);
  const [pendingOutputDelete, setPendingOutputDelete] = useState(false);
  const [pendingFrameDeleteId, setPendingFrameDeleteId] = useState<string | null>(null);
  const outputDeleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const outputSectionRef = useRef<HTMLElement | null>(null);

  const pendingFrameDelete = project.shots.reduce<{
    shot: VideoShot;
    frame: VideoShot["frames"][number];
  } | null>(
    (current, shot) =>
      current ||
      (() => {
        const frame = shot.frames.find((item) => item.id === pendingFrameDeleteId);
        return frame ? { shot, frame } : null;
      })(),
    null,
  );

  useEffect(() => {
    const output = outputSectionRef.current;
    if (!output) return;
    const outputMedia = output.querySelector<HTMLElement>(".video-project-output-media, .video-project-output-empty");
    if (!outputMedia) return;
    const measure = () => {
      setOutputHeight(Math.ceil(outputMedia.getBoundingClientRect().height));
    };
    const animationFrame = requestAnimationFrame(measure);
    if (typeof ResizeObserver === "undefined") return () => cancelAnimationFrame(animationFrame);
    const observer = new ResizeObserver(measure);
    observer.observe(outputMedia);
    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
    };
  }, [project.activeVersionId, project.outputVideo?.id]);

  function resetFrameUpload() {
    setFrameUploads([]);
    setFrameUploadError("");
    setFrameUploadProgress(null);
  }

  function resetOutputUpload() {
    setOutputUpload(null);
    setOutputUploadError("");
    setOutputDropActive(false);
  }

  function selectFrameUploads(files: File[]) {
    if (frameUploadLock.current) return;
    setFrameUploads(files);
    setFrameUploadError("");
    setFrameUploadProgress(null);
  }

  function selectOutputUpload(file: File | null | undefined) {
    if (!file) return;
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type)) {
      setOutputUpload(null);
      setOutputUploadError("请选择 MP4、WebM 或 MOV 视频。");
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setOutputUpload(null);
      setOutputUploadError("项目成片不能超过 500MB。");
      return;
    }
    setOutputUpload(file);
    setOutputUploadError("");
  }

  async function submitFrameUpload(uploadingShot: VideoShot | null) {
    if (frameUploadLock.current) return false;
    if (!uploadingShot || !frameUploads.length) {
      setFrameUploadError("请先选择至少一张图片。");
      return false;
    }
    frameUploadLock.current = true;
    setFrameActionSaving(true);
    setFrameUploadError("");
    setFrameUploadProgress({ completed: 0, total: frameUploads.length });
    setMessage("");
    let completed = 0;
    try {
      // Each response includes the latest project; keep uploads in selection order.
      for (const file of frameUploads) {
        const result = await uploadVideoFrame(project.id, uploadingShot.id, file, project.activeVersionId || "");
        setProject(result.project);
        completed += 1;
        setFrameUploads((current) => current.filter((item) => item !== file));
        setFrameUploadProgress({ completed, total: frameUploads.length });
      }
      setMessage(`已添加 ${completed} 张项目内关键帧快照。`);
      return true;
    } catch (reason) {
      const error = reason instanceof Error ? reason.message : "无法添加关键帧";
      setFrameUploadError(`已添加 ${completed} 张，剩余 ${frameUploads.length - completed} 张未添加。${error}；可重试剩余图片。`);
      return false;
    } finally {
      frameUploadLock.current = false;
      setFrameActionSaving(false);
    }
  }

  async function submitProjectOutput() {
    if (!outputUpload) {
      setOutputUploadError("请先选择一个视频文件。");
      return false;
    }
    setOutputUploadSaving(true);
    setOutputUploadError("");
    setMessage("");
    try {
      const result = await uploadVideoOutput(project.id, outputUpload, project.activeVersionId || "");
      setProject(result.project);
      setMessage(project.outputVideo ? "已替换项目成片。" : "已上传项目成片。");
      return true;
    } catch (reason) {
      setOutputUploadError(reason instanceof Error ? reason.message : "无法上传项目成片");
      return false;
    } finally {
      setOutputUploadSaving(false);
    }
  }

  async function deleteProjectOutput() {
    if (!project.outputVideo) return;
    setOutputDeleteSaving(true);
    setMessage("");
    try {
      const result = await deleteVideoOutput(project.id, project.activeVersionId || "");
      setProject(result);
      setPendingOutputDelete(false);
      setMessage("已删除项目成片副本，关键帧和原始视频未受影响。");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "无法删除项目成片");
    } finally {
      setOutputDeleteSaving(false);
    }
  }

  async function deleteFrame(shotId: string, frameId: string) {
    setFrameActionSaving(true);
    setMessage("");
    try {
      const result = await deleteVideoFrame(project.id, shotId, frameId, project.activeVersionId || "");
      setProject(result.project);
      setPendingFrameDeleteId(null);
      setMessage("已删除项目内关键帧快照，来源图片未受影响。");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "无法删除关键帧");
    } finally {
      setFrameActionSaving(false);
    }
  }

  return {
    frameActionSaving,
    frameUploads,
    frameUploadError,
    frameUploadProgress,
    outputUpload,
    setOutputUpload,
    outputUploadError,
    outputDropActive,
    setOutputDropActive,
    outputAspectRatio,
    setOutputAspectRatio,
    outputHeight,
    outputUploadSaving,
    outputDeleteSaving,
    pendingOutputDelete,
    setPendingOutputDelete,
    pendingFrameDeleteId,
    setPendingFrameDeleteId,
    pendingFrameDelete,
    outputDeleteTriggerRef,
    outputSectionRef,
    resetFrameUpload,
    resetOutputUpload,
    selectFrameUploads,
    selectOutputUpload,
    submitFrameUpload,
    submitProjectOutput,
    deleteProjectOutput,
    deleteFrame,
  };
}
