import { requestEmpty, requestJson } from "./api-client";
import type { VideoProject, VideoProjectListItem } from "./video-projects";

function projectPath(projectId: string) {
  return `/api/video-projects/${encodeURIComponent(projectId)}`;
}

function versionQuery(versionId?: string) {
  return versionId ? `?version=${encodeURIComponent(versionId)}` : "";
}

function jsonRequest<T>(path: string, method: string, body: unknown, fallbackMessage: string, fetcher: typeof fetch) {
  return requestJson<T>(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }, { fallbackMessage, fetcher });
}

export function saveVideoProject(projectId: string, input: unknown, fetcher: typeof fetch = fetch) {
  return jsonRequest<VideoProject>(projectPath(projectId), "PUT", input, "无法保存项目", fetcher);
}

export function setVideoProjectArchive(projectId: string, archived: boolean, fetcher: typeof fetch = fetch) {
  return jsonRequest<VideoProjectListItem>(projectPath(projectId), "PATCH", { archived }, archived ? "无法归档视频项目" : "无法恢复视频项目", fetcher);
}

export function deleteVideoProjectRecord(projectId: string, fetcher: typeof fetch = fetch) {
  return requestEmpty(projectPath(projectId), {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirmed: true }),
  }, { fallbackMessage: "无法删除视频项目", fetcher });
}

export function removeVideoPromptLink(projectId: string, promptId: string, fetcher: typeof fetch = fetch) {
  return jsonRequest<Record<string, unknown>>(`${projectPath(projectId)}/prompt-links`, "DELETE", { promptId }, "无法移除提示词关联", fetcher);
}

export function removeVideoAssetLink(projectId: string, assetId: string, fetcher: typeof fetch = fetch) {
  return jsonRequest<Record<string, unknown>>(`${projectPath(projectId)}/digital-asset-links`, "DELETE", { assetId }, "无法移除数字资产关联", fetcher);
}

export function uploadVideoFrame(projectId: string, shotId: string, file: File, versionId = "", fetcher: typeof fetch = fetch) {
  const body = new FormData();
  body.append("file", file);
  body.append("versionId", versionId);
  return requestJson<{ project: VideoProject }>(`${projectPath(projectId)}/shots/${encodeURIComponent(shotId)}/frames`, {
    method: "POST",
    body,
  }, { fallbackMessage: "无法添加关键帧", fetcher });
}

export function uploadVideoOutput(projectId: string, file: File, versionId = "", fetcher: typeof fetch = fetch) {
  const body = new FormData();
  body.append("file", file);
  body.append("versionId", versionId);
  return requestJson<{ project: VideoProject }>(`${projectPath(projectId)}/output`, {
    method: "POST",
    body,
  }, { fallbackMessage: "无法上传项目成片", fetcher });
}

export function deleteVideoOutput(projectId: string, versionId = "", fetcher: typeof fetch = fetch) {
  return requestJson<VideoProject>(`${projectPath(projectId)}/output${versionQuery(versionId)}`, { method: "DELETE" }, {
    fallbackMessage: "无法删除项目成片",
    fetcher,
  });
}

export function deleteVideoFrame(projectId: string, shotId: string, frameId: string, versionId = "", fetcher: typeof fetch = fetch) {
  return requestJson<{ project: VideoProject }>(
    `${projectPath(projectId)}/shots/${encodeURIComponent(shotId)}/frames/${encodeURIComponent(frameId)}${versionQuery(versionId)}`,
    { method: "DELETE" },
    { fallbackMessage: "无法删除关键帧", fetcher },
  );
}

export function getVideoPromptPackage(projectId: string, versionId = "", fetcher: typeof fetch = fetch) {
  return requestJson<unknown>(`${projectPath(projectId)}/prompt-package${versionQuery(versionId)}`, { cache: "no-store" }, {
    fallbackMessage: "无法读取提示词包",
    fetcher,
  });
}

export function adoptVideoVersion(projectId: string, versionId: string, fetcher: typeof fetch = fetch) {
  return requestJson<VideoProject>(`${projectPath(projectId)}/versions/${encodeURIComponent(versionId)}`, { method: "PATCH" }, {
    fallbackMessage: "无法设为当前采用版本",
    fetcher,
  });
}

export function createVideoVersion(projectId: string, input: unknown, fetcher: typeof fetch = fetch) {
  return jsonRequest<VideoProject>(`${projectPath(projectId)}/versions`, "POST", input, "无法新建版本", fetcher);
}

export function revealVideoProjectFolder(projectId: string, fetcher: typeof fetch = fetch) {
  return requestJson<{ opened: boolean }>(`${projectPath(projectId)}/reveal-folder`, { method: "POST" }, {
    fallbackMessage: "无法打开项目文件夹",
    fetcher,
  });
}
