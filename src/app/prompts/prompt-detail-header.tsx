"use client";

import type { PromptMediaType } from "@/lib/prompts";
import type { usePromptDetail } from "./use-prompt-detail";

const mediaLabel: Record<PromptMediaType, string> = { image: "图片提示词", video: "视频提示词" };

export default function PromptDetailHeader({ controller }: { controller: ReturnType<typeof usePromptDetail>["header"] }) {
  const { selected, draft, loading, updatingFavorite, deleting, setDraft, toggleFavorite, setConfirmationTarget } = controller;

  return (
    <header className="prompts-top detail-top">
      <div>
        <p className="eyebrow">{selected ? `${mediaLabel[draft.mediaType].toUpperCase()} · ${draft.status === "published" ? "已发布" : "草稿"}` : "NEW PROMPT"}</p>
        <h1 className="editable-detail-title">
          <input
            aria-label="提示词标题"
            disabled={loading}
            maxLength={80}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            placeholder="未命名提示词"
            value={loading ? "正在读取…" : draft.title}
          />
        </h1>
      </div>
      <div className="detail-top-status">
        <span data-status={draft.status}>{draft.status === "published" ? "已发布" : "草稿"}</span>
        <small>{selected ? `版本 ${selected.versions.length}` : "尚未保存"}</small>
        {selected ? <button aria-label={selected.isFavorite ? "取消收藏提示词" : "收藏提示词"} aria-pressed={selected.isFavorite} className="prompt-favorite-toggle" disabled={updatingFavorite} onClick={toggleFavorite} type="button"><svg aria-hidden="true" fill={selected.isFavorite ? "currentColor" : "none"} viewBox="0 0 24 24"><path d="m12 3 2.78 5.63 6.22.9-4.5 4.39 1.06 6.2L12 17.2l-5.56 2.92 1.06-6.2L3 9.53l6.22-.9L12 3Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg></button> : null}
        {selected ? <details className="prompt-danger-menu"><summary aria-label="更多提示词操作">⋯</summary><div><p>删除提示词会同时删除采集原文，以及关联的本地图片和视频素材。</p><button disabled={deleting} onClick={() => setConfirmationTarget("prompt")} type="button">删除提示词</button></div></details> : null}
      </div>
    </header>
  );
}
