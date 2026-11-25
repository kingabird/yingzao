"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { filterPrompts } from "@/lib/prompt-filters";
import type { PromptSummary } from "@/lib/prompt-summary";
import type { Prompt, PromptMediaType, PromptStatus } from "@/lib/prompts";

const mediaLabel: Record<PromptMediaType, string> = { image: "图片", video: "视频" };

function FilterButtons<T extends string>({ label, options, value, onChange, showLabel = true }: {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  showLabel?: boolean;
}) {
  return (
    <fieldset aria-label={showLabel ? undefined : label} className="prompt-filter-group">
      {showLabel ? <legend>{label}</legend> : null}
      <div className="prompt-filter-options">
        {options.map((option) => (
          <button aria-pressed={value === option.value} key={option.value} onClick={() => onChange(option.value)} type="button">
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(new Date(value));
}

export default function PromptsClient() {
  const [prompts, setPrompts] = useState<PromptSummary[]>([]);
  const [portraitPreviews, setPortraitPreviews] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("全部");
  const [tag, setTag] = useState("全部");
  const [status, setStatus] = useState<"全部" | PromptStatus>("全部");
  const [mediaType, setMediaType] = useState<"全部" | PromptMediaType>("全部");
  const [favorite, setFavorite] = useState<"全部" | "已收藏">("全部");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingFavoriteId, setUpdatingFavoriteId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/prompts?view=summary", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("无法读取本地资料库");
        return response.json() as Promise<{ prompts: PromptSummary[] }>;
      })
      .then((library) => {
        setPrompts(library.prompts);
      })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const categories = useMemo(() => ["全部", ...Array.from(new Set(prompts.map((prompt) => prompt.category))).filter(Boolean)], [prompts]);
  const tags = useMemo(() => ["全部", ...Array.from(new Set(prompts.flatMap((prompt) => prompt.tags)))], [prompts]);
  const filtered = useMemo(() => filterPrompts(prompts, { query, category, tag, status, mediaType, favorite }), [prompts, query, category, tag, status, mediaType, favorite]);
  const activeFilterCount = [query.trim(), category !== "全部", tag !== "全部", status !== "全部", mediaType !== "全部", favorite !== "全部"].filter(Boolean).length;

  function clearFilters() {
    setQuery("");
    setCategory("全部");
    setTag("全部");
    setStatus("全部");
    setMediaType("全部");
    setFavorite("全部");
  }

  async function toggleFavorite(prompt: PromptSummary) {
    const isFavorite = !prompt.isFavorite;
    setUpdatingFavoriteId(prompt.id);
    setError("");
    try {
      const response = await fetch(`/api/prompts/${prompt.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isFavorite }),
      });
      const body = await response.json() as Prompt & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "无法更新收藏状态");
      setPrompts((current) => current.map((item) => item.id === body.id ? { ...item, isFavorite: body.isFavorite, updatedAt: body.updatedAt } : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法更新收藏状态");
    } finally {
      setUpdatingFavoriteId("");
    }
  }

  function detectPortraitPreview(url: string, image: HTMLImageElement) {
    const isPortrait = image.naturalWidth > 0 && image.naturalHeight / image.naturalWidth >= 1.5;
    setPortraitPreviews((current) => current[url] === isPortrait ? current : { ...current, [url]: isPortrait });
  }

  return (
    <main className="prompts-page">
      <header className="prompts-top prompt-library-top">
        <div><p className="eyebrow">PROMPT ARCHIVE / LOCAL JSON</p><h1>提示词资料室</h1></div>
        <div className="prompt-top-actions">
          <Link className="secondary-link" href="/prompts/combinations">提示词组合</Link>
          <Link className="secondary-link" href="/prompts/inbox">采集箱</Link>
          <Link className="secondary-link" href="/prompts/archive-action-group">归档动作组</Link>
          <Link className="secondary-link" href="/prompts/new?template=1">从模板新建</Link>
          <Link className="primary" href="/prompts/new">新建提示词 <span aria-hidden="true">→</span></Link>
        </div>
      </header>

      <div className="library-layout">
        <div className="library-toolbar">
          <label className="prompt-search">
            <input aria-label="搜索提示词" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="标题、分类、标签或正文" />
          </label>
          <FilterButtons
            label="类型"
            options={[{ label: "全部", value: "全部" }, { label: "图片", value: "image" }, { label: "视频", value: "video" }]}
            value={mediaType}
            onChange={setMediaType}
            showLabel={false}
          />
          <FilterButtons
            label="状态"
            options={[{ label: "全部", value: "全部" }, { label: "已发布", value: "published" }, { label: "草稿", value: "draft" }]}
            value={status}
            onChange={setStatus}
            showLabel={false}
          />
          <FilterButtons
            label="收藏"
            options={[{ label: "全部", value: "全部" }, { label: "已收藏", value: "已收藏" }]}
            value={favorite}
            onChange={setFavorite}
            showLabel={false}
          />
          <button
            aria-controls="prompt-secondary-filters"
            aria-expanded={filtersOpen}
            className="mobile-filter-trigger"
            onClick={() => setFiltersOpen((current) => !current)}
            type="button"
          >
            筛选{activeFilterCount ? <span>{activeFilterCount}</span> : null}
          </button>
        </div>

        <aside className="filters" data-open={filtersOpen} id="prompt-secondary-filters">
          <div className="filters-heading">
            <div><p className="eyebrow">FILTERS</p><h2>分类与标签</h2></div>
            <button className="filter-panel-close" onClick={() => setFiltersOpen(false)} type="button">收起</button>
          </div>

          <FilterButtons
            label="分类"
            options={categories.map((item) => ({ label: item, value: item }))}
            value={category}
            onChange={setCategory}
          />
          <FilterButtons
            label="标签"
            options={tags.map((item) => ({ label: item, value: item }))}
            value={tag}
            onChange={setTag}
          />

          <div className="active-filters">
            <span>{activeFilterCount ? `已启用 ${activeFilterCount} 个条件` : "当前显示全部内容"}</span>
            <button disabled={!activeFilterCount} onClick={clearFilters} type="button">清除筛选</button>
          </div>
          <small>本地 JSON 资产库<br />由 Codex 或人工维护</small>
        </aside>

        <section className="library library-full">
          <div className="library-head">
            <div><p className="eyebrow">LIBRARY</p><h2>{filtered.length} 条提示词</h2></div>
            <span>进入单条后查看生成结果与参数</span>
          </div>

          {loading ? <p className="state">正在读取…</p> : error ? <p className="state">{error}</p> : filtered.length === 0 ? (
            <div className="state"><h2>没有匹配项</h2><p>可以调整搜索词，或清除当前筛选条件。</p><button onClick={clearFilters}>清除筛选</button></div>
          ) : (
            <div className="library-grid">
              {filtered.map((prompt) => {
                const preview = prompt.preview;
                return (
                  <article className={`prompt-card ${preview ? "has-preview" : "text-only"}`} key={prompt.id}>
                    <Link className="prompt-card-link" href={`/prompts/${prompt.id}`}>
                      {preview ? (
                        <span className="prompt-card-preview">
                          <Image alt={`${prompt.title} 的${preview.origin === "generated" ? "最新生成结果" : "已下载图片"}`} data-portrait={preview.isPortrait || portraitPreviews[preview.url] || undefined} onLoad={(event) => detectPortraitPreview(preview.url, event.currentTarget)} src={preview.url} width={640} height={480} sizes="(max-width: 680px) 100vw, (max-width: 1200px) 40vw, 25vw" loading="lazy" unoptimized={!preview.url.startsWith("/api/")} />
                          <i>{preview.origin === "generated" ? `${prompt.resultCount} 个生成结果` : "已下载图片"}</i>
                        </span>
                      ) : null}
                      <span className="prompt-card-body">
                        <span className="prompt-card-meta">
                          <em>{mediaLabel[prompt.mediaType]}</em>
                          <em data-status={prompt.status}>{prompt.status === "published" ? "已发布" : "草稿"}</em>
                          <small>{prompt.category}</small>
                        </span>
                        <strong>{prompt.title}</strong>
                        <span className="prompt-card-model">{prompt.model ?? "未指定模型"} · 更新于 {displayDate(prompt.updatedAt)}</span>
                        <span className="prompt-card-tags">{prompt.tags.length ? prompt.tags.map((item) => `#${item}`).join("  ") : "暂无标签"}</span>
                        <span className="prompt-card-result">{prompt.resultCount ? `${prompt.resultCount} 个生成结果` : "暂无生成结果"}<i aria-hidden="true">→</i></span>
                      </span>
                    </Link>
                    <button aria-label={prompt.isFavorite ? `取消收藏“${prompt.title}”` : `收藏“${prompt.title}”`} aria-pressed={prompt.isFavorite} className="prompt-card-favorite" disabled={updatingFavoriteId === prompt.id} onClick={() => void toggleFavorite(prompt)} type="button"><svg aria-hidden="true" fill={prompt.isFavorite ? "currentColor" : "none"} viewBox="0 0 24 24"><path d="m12 3 2.78 5.63 6.22.9-4.5 4.39 1.06 6.2L12 17.2l-5.56 2.92 1.06-6.2L3 9.53l6.22-.9L12 3Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg></button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
