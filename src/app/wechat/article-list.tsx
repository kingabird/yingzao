"use client";

/* eslint-disable @next/next/no-img-element -- article media is served by dynamic local API routes */

import {
  ARTICLE_TYPE_LABELS,
  articlePreviewText,
  articleStatusLabel,
} from "@/lib/article-view";
import type { Article, ArticleType } from "@/lib/articles";
import ArticleNewMenu from "./article-new-menu";

function articleImageUrl(articleId: string, imageId: string) {
  return `/api/articles/${encodeURIComponent(articleId)}/images/${encodeURIComponent(imageId)}/file`;
}

type ArticleListProps = {
  articles: Article[];
  totalCount: number;
  loading: boolean;
  xiaohongshuPublishingArticleId: string;
  douyinPublishingArticleId: string;
  onCreate: (type: ArticleType, returnFocusTarget: HTMLButtonElement) => void;
  onDelete: (article: Article, returnFocusTarget: HTMLButtonElement) => void;
  onEdit: (article: Article, returnFocusTarget: HTMLButtonElement) => void;
  onOpen: (article: Article, returnFocusTarget: HTMLButtonElement) => void;
  onPublishXiaohongshu: (article: Article, returnFocusTarget: HTMLButtonElement) => void;
  onPublishDouyin: (article: Article, returnFocusTarget: HTMLButtonElement) => void;
};

export default function ArticleList({
  articles,
  totalCount,
  loading,
  xiaohongshuPublishingArticleId,
  douyinPublishingArticleId,
  onCreate,
  onDelete,
  onEdit,
  onOpen,
  onPublishXiaohongshu,
  onPublishDouyin,
}: ArticleListProps) {
  const publicationBusy = Boolean(xiaohongshuPublishingArticleId || douyinPublishingArticleId);
  return (
    <section aria-labelledby="wechat-list-heading" className="wechat-list-section">
      <div className="wechat-section-head">
        <div>
          <p className="eyebrow">ARTICLE LIBRARY</p>
          <h2 id="wechat-list-heading">文章列表</h2>
        </div>
      </div>
      {loading ? (
        <p className="wechat-empty-state">正在读取文章…</p>
      ) : articles.length ? (
        <div className="article-card-grid">
          {articles.map((article) => (
            <article className="article-card" key={article.id}>
              <button aria-label={`阅读 ${article.title}`} className="article-card-open" onClick={(event) => onOpen(article, event.currentTarget)} type="button">
                <div className={`article-card-media ${article.type}`}>
                  {article.images[0] ? <img alt="" src={articleImageUrl(article.id, article.images[0].id)} /> : <span>{article.type === "carousel" ? "轮播" : "文章"}</span>}
                  <i>{ARTICLE_TYPE_LABELS[article.type]}</i>
                </div>
                <div className="article-card-copy">
                  <div>
                    <span>{articleStatusLabel(article)}</span>
                    <time>{new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(new Date(article.updatedAt))}</time>
                  </div>
                  <h3>{article.title}</h3>
                  <p>{articlePreviewText(article)}</p>
                  <small>{article.images.length} 张图片 · 点击阅读全文</small>
                </div>
              </button>
              <div className="article-card-actions">
                <button
                  aria-busy={xiaohongshuPublishingArticleId === article.id}
                  aria-label={`发布 ${article.title} 到小红书`}
                  className="article-card-publish"
                  data-pending={xiaohongshuPublishingArticleId === article.id}
                  disabled={article.status !== "completed" || publicationBusy}
                  onClick={(event) => onPublishXiaohongshu(article, event.currentTarget)}
                  title={article.status === "completed" ? "发布到小红书" : "完成文章后可发布"}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                    <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 13v6h14v-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                  </svg>
                </button>
                <button
                  aria-busy={douyinPublishingArticleId === article.id}
                  aria-label={`发布 ${article.title} 到抖音`}
                  className="article-card-publish article-card-publish-douyin"
                  data-pending={douyinPublishingArticleId === article.id}
                  disabled={article.status !== "completed" || !article.images.length || publicationBusy}
                  onClick={(event) => onPublishDouyin(article, event.currentTarget)}
                  title={article.status !== "completed" ? "完成文章后可发布" : article.images.length ? "发布到抖音" : "添加图片后可发布到抖音"}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                    <path d="M9 18.2a3.2 3.2 0 1 1 2.4-3.1V5.2c1.5 2.1 3.2 3.2 5.6 3.5v2.8c-2.1-.2-3.9-1-5.6-2.4v6a3.2 3.2 0 0 1-2.4 3.1Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                  </svg>
                </button>
                <button aria-label={`编辑 ${article.title}`} onClick={(event) => onEdit(article, event.currentTarget)} title="编辑" type="button">
                  <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                    <path d="m14.7 5.3 4 4M4 20l3.6-.8L19.4 7.4a1.4 1.4 0 0 0 0-2l-.8-.8a1.4 1.4 0 0 0-2 0L4.8 16.4 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                  </svg>
                </button>
                <button aria-label={`删除 ${article.title}`} onClick={(event) => onDelete(article, event.currentTarget)} title="删除" type="button">
                  <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                    <path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                  </svg>
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="wechat-empty-state">
          <strong>{totalCount ? "没有符合条件的文章" : "还没有文章"}</strong>
          <p>{totalCount ? "试试调整搜索词或文章类型。" : "选择新建文章或图文，内容会先保存在本地。"}</p>
          {totalCount ? null : <ArticleNewMenu onSelect={onCreate} />}
        </div>
      )}
    </section>
  );
}
