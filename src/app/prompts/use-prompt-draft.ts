"use client";

import { useEffect, useState } from "react";
import { createPromptRecord, deletePromptRecord, getCaptureRecord, getPoseAssets, getPromptDetail, linkCaptureToPrompt, updatePromptFavorite, updatePromptRecord } from "@/lib/prompt-client-api";
import { applyPromptMediaType, createBlankPromptDraft, createPosePromptDraft, loadedPromptClientState, updatePromptTagsInput } from "@/lib/prompt-client-state";
import { captureToPromptDraft, composePromptWithAction, formatPromptForCopy, preferredPromptLanguage, restorePromptSourceText, toPromptDraft } from "@/lib/prompt-detail";
import { imageStylePresets, isImageStylePresetApplied, promptPresetLanguage, toggleImageStylePreset } from "@/lib/prompt-style-presets";
import type { Prompt, PromptInput, PromptMediaType, PromptStatus } from "@/lib/prompts";
import type { PoseAsset } from "@/lib/pose-assets";
import { handoffPrefix, parseHandoff } from "@/lib/prompt-composer";
import { requestJson } from "@/lib/api-client";
import type { PromptCombination } from "@/lib/prompt-vocabulary";
import type { PromptDetailOptions, PromptFeedback } from "./prompt-detail-types";
type DraftOptions = PromptDetailOptions & PromptFeedback & {
  initializeMedia: (state: ReturnType<typeof loadedPromptClientState>) => void;
  selectResult: (id: string) => void;
  closeConfirmation: () => void;
};

export function usePromptDraft({ promptId, captureId, combinationId, combinationDraftId, poseSeed, initializeMedia, selectResult, closeConfirmation, setMessage, setError }: DraftOptions) {
  const [selected, setSelected] = useState<Prompt | null>(null);
  const [poses, setPoses] = useState<PoseAsset[]>([]);
  const [draft, setDraft] = useState<PromptInput>(() => poseSeed ? createPosePromptDraft(poseSeed) : createBlankPromptDraft());
  const [tagsInputValue, setTagsInputValue] = useState("");
  const [loading, setLoading] = useState(Boolean(promptId || captureId || combinationId || combinationDraftId));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [promptLanguage, setPromptLanguage] = useState<"source" | "zh">("source");
  const [updatingFavorite, setUpdatingFavorite] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        if (promptId) {
          const { prompt, assets, poses: loadedPoses } = await getPromptDetail(promptId);
          if (cancelled) return;
          const state = loadedPromptClientState(prompt, assets);
          setSelected(prompt);
          setDraft(state.draft);
          setTagsInputValue(state.draft.tags.join(", "));
          setPromptLanguage(state.promptLanguage);
          initializeMedia(state);
          setPoses(loadedPoses);

        } else if (captureId) {
          const [capture, loadedPoses] = await Promise.all([getCaptureRecord(captureId), getPoseAssets()]);
          if (!cancelled) {
            const captureDraft = captureToPromptDraft(capture);
            setDraft(captureDraft);
            setTagsInputValue(captureDraft.tags.join(", "));
            setPromptLanguage("source");
            setPoses(loadedPoses);
          }
        } else if (combinationDraftId) {
          const snapshot = parseHandoff(sessionStorage.getItem(handoffPrefix + combinationDraftId));
          const loadedPoses = await getPoseAssets();
          if (!cancelled) {
            setDraft({ ...createBlankPromptDraft(), title: snapshot.name, positive: snapshot.text });
            setPromptLanguage("source"); setPoses(loadedPoses);
            setMessage("已带入临时组合副本，尚未保存为提示词");
          }
        } else if (combinationId) {
          const [combination, loadedPoses] = await Promise.all([
            requestJson<PromptCombination>(`/api/prompt-combinations/${encodeURIComponent(combinationId)}`, { cache: "no-store" }, { fallbackMessage: "无法载入提示词组合" }),
            getPoseAssets(),
          ]);
          if (!cancelled) {
            setDraft({ ...createBlankPromptDraft(), title: combination.name, positive: combination.text });
            setPromptLanguage("source");
            setPoses(loadedPoses);
            setMessage("已带入组合副本，可继续编辑；保存后创建独立提示词");
          }
        } else {
          const loadedPoses = await getPoseAssets();
          if (!cancelled) setPoses(loadedPoses);
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "无法读取本地资料库");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [captureId, promptId, combinationId, combinationDraftId, initializeMedia, setError, setMessage]);

  const hasBothPromptLanguages = Boolean(draft.positive) && Boolean(draft.positiveZh);

  const activePositive = promptLanguage === "zh" ? draft.positiveZh ?? "" : draft.positive ?? "";

  const activeNegative = promptLanguage === "zh" ? draft.negativeZh ?? "" : draft.negative;

  const isActionGroup = draft.parameters.styleHint === "动作组归档";

  const stylePresetLanguage = promptLanguage === "zh" ? "zh" : promptPresetLanguage(activePositive);

  const stylePresetCopy = stylePresetLanguage === "zh"
    ? { heading: "画面风格预设", hint: "追加到当前正向提示词，可再次点击移除", added: "已添加", removed: "已移除" }
    : { heading: "Visual style presets", hint: "Append to the current positive prompt; click again to remove", added: "Added", removed: "Removed" };

  function setMediaType(mediaType: PromptMediaType) {
    setDraft((current) => applyPromptMediaType(current, mediaType));
  }

  function changeTagsInput(value: string) {
    const next = updatePromptTagsInput(value);
    setTagsInputValue(next.value);
    setDraft((current) => ({ ...current, tags: next.tags }));
  }

  function restoreSourceText() {
    if (!draft.sourceText) return;
    setDraft((current) => restorePromptSourceText(current));
    closeConfirmation();
    setPromptLanguage("source");
    setMessage("已恢复采集原文");
    setError("");
  }

  function toggleStylePreset(preset: typeof imageStylePresets[number]) {
    const wasApplied = isImageStylePresetApplied(activePositive, preset, stylePresetLanguage);
    setDraft((current) => promptLanguage === "zh"
      ? { ...current, positiveZh: toggleImageStylePreset(current.positiveZh ?? "", preset, "zh") }
      : { ...current, positive: toggleImageStylePreset(current.positive ?? "", preset, promptPresetLanguage(current.positive ?? "")) });
    setMessage(`${wasApplied ? stylePresetCopy.removed : stylePresetCopy.added} ${preset.label[stylePresetLanguage]}${stylePresetLanguage === "zh" ? "预设" : " preset"}`);
    setError("");
  }

  async function save(nextStatus: PromptStatus) {
    setSaving(true);
    setError("");
    setMessage("");
    const payload = { ...draft, status: nextStatus, tags: draft.tags.map((item) => item.trim()).filter(Boolean) };

    try {
      const body = selected ? await updatePromptRecord(selected.id, payload) : await createPromptRecord(payload);
      const captureUpdated = captureId && !selected
        ? await linkCaptureToPrompt(captureId, body.id).then(() => true).catch(() => false)
        : true;
      setSelected(body);
      setDraft(toPromptDraft(body));
      setTagsInputValue(body.tags.join(", "));
      setPromptLanguage(preferredPromptLanguage(body));
      selectResult(body.results.at(-1)?.id ?? "");
      setMessage(captureUpdated
        ? nextStatus === "published" ? "已发布并保存新版本" : "草稿已保存为新版本"
        : "提示词已保存，但采集箱记录暂时无法清理");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function copy(activeActionPrompt: string, hasPoseReference: boolean) {
    const effectivePositive = composePromptWithAction(activePositive, activeActionPrompt);
    try {
      await navigator.clipboard.writeText(formatPromptForCopy(effectivePositive, activeNegative));
      setMessage(activeActionPrompt
        ? `已复制${promptLanguage === "zh" ? "中文" : "原文"}基础提示词与当前动作`
        : hasPoseReference
          ? `已复制${promptLanguage === "zh" ? "中文" : "原文"}正向和负向提示词；另有 1 个动作图片参考未写入文本`
        : `已复制${promptLanguage === "zh" ? "中文" : "原文"}正向和负向提示词`);
    } catch {
      setError("浏览器无法访问剪贴板，请手动复制");
    }
  }

  async function toggleFavorite() {
    if (!selected) return;
    const isFavorite = !selected.isFavorite;
    setUpdatingFavorite(true);
    setError("");
    try {
      const body = await updatePromptFavorite(selected.id, isFavorite);
      setSelected(body);
      setDraft((current) => ({ ...current, isFavorite: body.isFavorite }));
      setMessage(body.isFavorite ? "已收藏提示词" : "已取消收藏");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法更新收藏状态");
    } finally {
      setUpdatingFavorite(false);
    }
  }

  async function deleteSelectedPrompt() {
    if (!selected) return;
    setDeleting(true);
    setError("");
    try {
      await deletePromptRecord(selected.id);
      window.location.assign("/prompts");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法删除提示词");
      setDeleting(false);
      closeConfirmation();
    }
  }

  return {
    selected, draft, poses, tagsInputValue, loading, saving, deleting, updatingFavorite, promptLanguage,
    hasBothPromptLanguages, activePositive, activeNegative, isActionGroup, stylePresetLanguage, stylePresetCopy,
    setSelected, setDraft, setPromptLanguage, setMediaType, changeTagsInput, restoreSourceText, toggleStylePreset, save, copy, toggleFavorite, deleteSelectedPrompt,
  };
}
