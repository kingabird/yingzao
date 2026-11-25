"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AssociationOptionCard, AssociationOptionGrid } from "@/app/components/association-option-card";
import CloseButton from "@/app/components/close-button";
import DialogSurface from "@/app/components/dialog-surface";
import type { usePromptDetail } from "./use-prompt-detail";

function articleImageUrl(articleId: string, imageId: string) {
  return `/api/articles/${encodeURIComponent(articleId)}/images/${encodeURIComponent(imageId)}/file`;
}

export default function ArticlePickerDialog({ controller }: { controller: ReturnType<typeof usePromptDetail>["dialogs"]["articlePicker"] }) {
  const { articles, articleLibraryError, articlePickerOpen, articlePickerTriggerRef, draft, linkingArticle, setArticlePickerOpen, linkArticle } = controller;
  const candidates = useMemo(() => articles.filter((article) => article.status === "completed"), [articles]);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(draft.articleId ?? candidates[0]?.id ?? "");
  const normalizedQuery = query.trim().toLocaleLowerCase("zh-CN");
  const visible = candidates.filter((article) => `${article.title} ${article.summary}`.toLocaleLowerCase("zh-CN").includes(normalizedQuery));
  const effectiveSelectedId = selectedId || draft.articleId || candidates[0]?.id || "";

  if (!articlePickerOpen) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (effectiveSelectedId) void linkArticle(effectiveSelectedId);
  }

  return <DialogSurface className="prompt-article-picker-dialog" describedBy="prompt-article-picker-description" labelledBy="prompt-article-picker-title" onRequestClose={() => { if (!linkingArticle) setArticlePickerOpen(false); }} open returnFocusRef={articlePickerTriggerRef} size="wide">
    <form onSubmit={submit}>
      <div className="prompt-article-picker-heading">
        <div><p className="eyebrow">LINK ARTICLE</p><h2 id="prompt-article-picker-title">关联文章</h2><p id="prompt-article-picker-description">从已完成的文章中选择一篇；关联不会修改文章内容或提示词正文。</p></div>
        <CloseButton aria-label="关闭关联文章弹窗" disabled={linkingArticle} onClick={() => setArticlePickerOpen(false)} />
      </div>
      {candidates.length ? <>
        <label className="prompt-article-search"><span>搜索文章</span><input data-dialog-initial-focus onChange={(event) => setQuery(event.target.value)} placeholder="输入标题或摘要" type="search" value={query} /></label>
        <AssociationOptionGrid ariaLabel="文章选择">
          {visible.length ? visible.map((article) => <AssociationOptionCard category={article.type === "carousel" ? "图文轮播" : "普通文章"} description={article.summary || (article.type === "carousel" ? article.caption : article.body) || "暂无摘要"} imageAlt={`${article.title}的文章封面`} imageUrl={article.images[0] ? articleImageUrl(article.id, article.images[0].id) : undefined} key={article.id} meta="已完成" onSelect={() => setSelectedId(article.id)} selected={effectiveSelectedId === article.id} title={article.title} />) : <p className="prompt-article-empty">没有匹配的文章。</p>}
        </AssociationOptionGrid>
      </> : <p className="prompt-article-empty">暂无已完成文章。请先在文章模块完成并保存文章。</p>}
      {articleLibraryError ? <p className="bad" role="alert">{articleLibraryError}</p> : null}
      <div className="prompt-article-picker-actions"><button disabled={linkingArticle} onClick={() => setArticlePickerOpen(false)} type="button">取消</button><button disabled={linkingArticle || !effectiveSelectedId} type="submit">{linkingArticle ? "关联中…" : "保存关联"}</button></div>
    </form>
  </DialogSurface>;
}
