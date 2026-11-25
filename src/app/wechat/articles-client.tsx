"use client";

import ConfirmationDialog from "@/app/components/confirmation-dialog";
import { ARTICLE_TYPE_LABELS } from "@/lib/article-view";
import ArticleEditor from "./article-editor";
import ArticleList from "./article-list";
import ArticleNewMenu from "./article-new-menu";
import ArticlePublicationFeedback from "./article-publication-feedback";
import ArticleReaderDialog from "./article-reader-dialog";
import useArticleLibrary from "./use-article-library";
import useDouyinPublication from "./use-douyin-publication";
import useXiaohongshuPublication from "./use-xiaohongshu-publication";

export default function ArticlesClient() {
  const library = useArticleLibrary();
  const xiaohongshuPublication = useXiaohongshuPublication(library.articles, library.lastOpenRef);
  const douyinPublication = useDouyinPublication(library.articles, library.lastOpenRef);

  return (
    <main className="wechat-page">
      <header className="wechat-hero">
        <div className="wechat-heading">
          <p className="eyebrow">WECHAT / LOCAL CONTENT</p>
          <div className="wechat-title-row">
            <h1>文章</h1>
            <p>管理两种本地文章：适合完整阅读的普通文章，以及像小红书一样浏览的图文轮播。</p>
          </div>
        </div>
        <ArticleNewMenu onSelect={library.openNew} />
      </header>
      <section aria-label="文章筛选" className="wechat-filter-bar">
        <label>
          <input aria-label="搜索文章" onChange={(event) => library.setQuery(event.target.value)} placeholder="标题或摘要" type="search" value={library.query} />
        </label>
        <div aria-label="文章类型" className="wechat-segment" role="group">
          {(["all", "article", "carousel"] as const).map((item) => (
            <button aria-pressed={library.filter === item} key={item} onClick={() => library.setFilter(item)} type="button">
              {item === "all" ? "全部" : ARTICLE_TYPE_LABELS[item]}
            </button>
          ))}
        </div>
      </section>
      {library.error ? <p className="wechat-message" role="alert">{library.error}</p> : null}
      <ArticlePublicationFeedback feedback={xiaohongshuPublication.feedback} onClose={xiaohongshuPublication.dismissFeedback} platformLabel="小红书发布" />
      <ArticlePublicationFeedback feedback={douyinPublication.feedback} onClose={douyinPublication.dismissFeedback} platformLabel="抖音发布" />
      <ArticleList
        articles={library.filteredArticles}
        loading={library.loading}
        onCreate={library.openNew}
        onDelete={library.requestDelete}
        onEdit={library.openEditor}
        onOpen={library.openReader}
        douyinPublishingArticleId={douyinPublication.publishingArticleId}
        onPublishDouyin={douyinPublication.request}
        onPublishXiaohongshu={xiaohongshuPublication.request}
        xiaohongshuPublishingArticleId={xiaohongshuPublication.publishingArticleId}
        totalCount={library.articles.length}
      />
      {library.editorArticle !== undefined ? (
        <ArticleEditor
          article={library.editorArticle}
          initialType={library.editorArticle?.type ?? library.newArticleType}
          key={library.editorArticle?.id || `new-${library.newArticleType}`}
          onClose={library.closeEditor}
          onSaved={library.upsert}
          returnFocusRef={library.lastOpenRef}
        />
      ) : null}
      <ArticleReaderDialog article={library.readerArticle} onClose={library.closeReader} returnFocusRef={library.lastOpenRef} />
      <ConfirmationDialog
        confirmLabel="确认填充"
        description={xiaohongshuPublication.fillTarget ? `确认后将打开小红书，并自动填充“${xiaohongshuPublication.fillTarget.title}”的${xiaohongshuPublication.fillTarget.images.length ? ` ${xiaohongshuPublication.fillTarget.images.length} 张图片、` : ""}标题和正文。内容只会进入待发布状态，不会自动点击发布。` : ""}
        eyebrow="CONFIRM XIAOHONGSHU FILL"
        onCancel={xiaohongshuPublication.cancel}
        onConfirm={xiaohongshuPublication.confirm}
        open={Boolean(xiaohongshuPublication.fillTarget)}
        returnFocusRef={library.lastOpenRef}
        title="填充到小红书？"
      />
      <ConfirmationDialog
        confirmLabel="确认填充"
        description={douyinPublication.fillTarget ? `确认后将打开抖音，并自动填充“${douyinPublication.fillTarget.title}”的 ${douyinPublication.fillTarget.images.length} 张图片、标题和正文。内容只会进入待发布状态，不会自动点击发布。` : ""}
        eyebrow="CONFIRM DOUYIN FILL"
        onCancel={douyinPublication.cancel}
        onConfirm={douyinPublication.confirm}
        open={Boolean(douyinPublication.fillTarget)}
        returnFocusRef={library.lastOpenRef}
        title="填充到抖音？"
      />
      <ConfirmationDialog
        confirmLabel="删除文章"
        description={library.deleteTarget ? `将删除“${library.deleteTarget.title}”及其专属图片，不会影响提示词、数字资产或创意项目中的来源文件。` : ""}
        onCancel={library.cancelDelete}
        onConfirm={library.confirmDelete}
        open={Boolean(library.deleteTarget)}
        title="删除本地文章"
      />
    </main>
  );
}
