import { requestEmpty, requestJson } from "./api-client";
import type { Asset } from "./assets";
import type { Capture } from "./captures";
import type { Prompt, PromptInput, PromptResult } from "./prompts";
import type { PoseAsset } from "./pose-assets";

function promptPath(promptId: string) {
  return `/api/prompts/${encodeURIComponent(promptId)}`;
}

function formWithFile(file: File) {
  const body = new FormData();
  body.append("file", file);
  return body;
}

export async function getPromptDetail(promptId: string, fetcher: typeof fetch = fetch) {
  const base = promptPath(promptId);
  const [prompt, assets, poses] = await Promise.all([
    requestJson<Prompt>(base, { cache: "no-store" }, {
      fallbackMessage: "没有找到这条提示词",
      fetcher,
    }),
    requestJson<{ assets?: Asset[] }>(`${base}/assets`, { cache: "no-store" }, {
      fallbackMessage: "无法读取提示词参考素材",
      fetcher,
    }).then((payload) => payload.assets ?? []).catch(() => []),
    requestJson<{ poses?: PoseAsset[] }>("/api/pose-assets", { cache: "no-store" }, {
      fallbackMessage: "无法读取动作库",
      fetcher,
    }).then((payload) => payload.poses ?? []).catch(() => []),
  ]);
  return { prompt, assets, poses };
}

export function getPoseAssets(fetcher: typeof fetch = fetch) {
  return requestJson<{ poses?: PoseAsset[] }>("/api/pose-assets", { cache: "no-store" }, {
    fallbackMessage: "无法读取动作库",
    fetcher,
  }).then((payload) => payload.poses ?? []);
}

export function getCaptureRecord(captureId: string, fetcher: typeof fetch = fetch) {
  return requestJson<Capture>(`/api/captures/${encodeURIComponent(captureId)}`, { cache: "no-store" }, {
    fallbackMessage: "没有找到这条采集内容",
    fetcher,
  });
}

export function createPromptRecord(input: PromptInput, fetcher: typeof fetch = fetch) {
  return requestJson<Prompt>("/api/prompts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }, { fallbackMessage: "保存失败", fetcher });
}

export function updatePromptRecord(promptId: string, input: PromptInput, fetcher: typeof fetch = fetch) {
  return requestJson<Prompt>(promptPath(promptId), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...input, projectIds: undefined }),
  }, { fallbackMessage: "保存失败", fetcher });
}

export function updatePromptFavorite(promptId: string, isFavorite: boolean, fetcher: typeof fetch = fetch) {
  return requestJson<Prompt>(promptPath(promptId), {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ isFavorite }),
  }, { fallbackMessage: "无法更新收藏状态", fetcher });
}

export function updatePromptArticleLink(promptId: string, articleId: string | undefined, fetcher: typeof fetch = fetch) {
  return requestJson<Prompt>(`${promptPath(promptId)}/article-link`, {
    method: articleId ? "POST" : "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(articleId ? { articleId } : {}),
  }, { fallbackMessage: articleId ? "无法关联文章" : "无法移除文章关联", fetcher });
}

export function linkCaptureToPrompt(captureId: string, promptId: string, fetcher: typeof fetch = fetch) {
  return requestEmpty(`/api/captures/${encodeURIComponent(captureId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ promptId }),
  }, { fallbackMessage: "无法更新采集内容", fetcher });
}

export function revealPromptImage(
  promptId: string,
  target: { assetId: string } | { resultId: string },
  fetcher: typeof fetch = fetch,
) {
  return requestJson<Record<string, never>>(`${promptPath(promptId)}/reveal-image`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(target),
  }, { fallbackMessage: "无法打开图片所在文件夹", fetcher });
}

export function uploadPromptSourceAsset(promptId: string, file: File, fetcher: typeof fetch = fetch) {
  return requestJson<{ asset: Asset }>(`${promptPath(promptId)}/assets`, {
    method: "POST",
    body: formWithFile(file),
  }, { fallbackMessage: `无法上传“${file.name}”`, fetcher });
}

export function uploadPromptResult(promptId: string, file: File, fetcher: typeof fetch = fetch) {
  return requestJson<{ prompt: Prompt; result: PromptResult }>(`${promptPath(promptId)}/results`, {
    method: "POST",
    body: formWithFile(file),
  }, { fallbackMessage: `无法上传“${file.name}”`, fetcher });
}

export function deletePromptRecord(promptId: string, fetcher: typeof fetch = fetch) {
  return requestEmpty(promptPath(promptId), { method: "DELETE" }, {
    fallbackMessage: "无法删除提示词",
    fetcher,
  });
}

export function deletePromptSourceAsset(assetId: string, fetcher: typeof fetch = fetch) {
  return requestEmpty(`/api/assets/${encodeURIComponent(assetId)}`, { method: "DELETE" }, {
    fallbackMessage: "无法删除图片",
    fetcher,
  });
}

export function deletePromptResult(promptId: string, resultId: string, fetcher: typeof fetch = fetch) {
  return requestJson<Prompt>(`${promptPath(promptId)}/results/${encodeURIComponent(resultId)}`, {
    method: "DELETE",
  }, { fallbackMessage: "无法删除生成图片", fetcher });
}
