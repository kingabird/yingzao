"use client";

import { useEffect, useRef, useState } from "react";
import { deleteArticleRecord, listArticleRecords } from "@/lib/article-client-api";
import {
  articleClientSelection,
  removeArticleFromLibrary,
  upsertArticleInLibrary,
  type ArticleClientFilter,
} from "@/lib/article-client-state";
import { articleDeepLink, articleListUrl, resolveArticleSelection } from "@/lib/article-navigation";
import type { Article, ArticleType } from "@/lib/articles";

export default function useArticleLibrary() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [filter, setFilter] = useState<ArticleClientFilter>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editorArticle, setEditorArticle] = useState<Article | null | undefined>(undefined);
  const [newArticleType, setNewArticleType] = useState<ArticleType>("article");
  const [readerArticle, setReaderArticle] = useState<Article | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Article | null>(null);
  const lastOpenRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    listArticleRecords()
      .then((nextArticles) => {
        setArticles(nextArticles);
        const selection = resolveArticleSelection(window.location.search, nextArticles);
        if (selection.state === "found") setReaderArticle(selection.article);
        if (selection.state === "missing") {
          setError("没有找到这个文章记录，已返回文章列表");
          window.history.replaceState(window.history.state, "", articleListUrl(window.location));
        }
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "无法读取文章"))
      .finally(() => setLoading(false));
  }, []);

  function upsert(article: Article) {
    setArticles((current) => upsertArticleInLibrary(current, article));
  }

  function openNew(type: ArticleType, returnFocusTarget: HTMLButtonElement) {
    lastOpenRef.current = returnFocusTarget;
    setNewArticleType(type);
    setEditorArticle(null);
  }

  function openEditor(article: Article, returnFocusTarget: HTMLButtonElement) {
    lastOpenRef.current = returnFocusTarget;
    setEditorArticle(article);
  }

  function closeEditor() {
    setEditorArticle(undefined);
  }

  function openReader(article: Article, returnFocusTarget?: HTMLElement) {
    if (returnFocusTarget) lastOpenRef.current = returnFocusTarget;
    setReaderArticle(article);
    window.history.replaceState(window.history.state, "", articleDeepLink(article.id));
  }

  function closeReader() {
    setReaderArticle(null);
    window.history.replaceState(window.history.state, "", articleListUrl(window.location));
  }

  function requestDelete(article: Article, returnFocusTarget: HTMLButtonElement) {
    lastOpenRef.current = returnFocusTarget;
    setDeleteTarget(article);
  }

  function rememberReturnFocus(returnFocusTarget: HTMLElement) {
    lastOpenRef.current = returnFocusTarget;
  }

  function cancelDelete() {
    setDeleteTarget(null);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteArticleRecord(deleteTarget.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法删除文章");
      return;
    }
    setArticles((current) => removeArticleFromLibrary(current, deleteTarget.id));
    setDeleteTarget(null);
    if (readerArticle?.id === deleteTarget.id) closeReader();
  }

  return {
    articles,
    filteredArticles: articleClientSelection(articles, filter, query),
    filter,
    query,
    loading,
    error,
    editorArticle,
    newArticleType,
    readerArticle,
    deleteTarget,
    lastOpenRef,
    setFilter,
    setQuery,
    upsert,
    openNew,
    openEditor,
    closeEditor,
    openReader,
    closeReader,
    requestDelete,
    rememberReturnFocus,
    cancelDelete,
    confirmDelete,
  };
}
