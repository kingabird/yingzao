"use client";

import LocalOnly from "@/app/components/local-features";
import { useCallback, useEffect, useId, useState, type RefObject } from "react";
import DialogSurface from "@/app/components/dialog-surface";
import ImageCarousel from "@/app/components/image-carousel";
import { revealArticleFolder } from "@/lib/article-client-api";
import { articleCarouselPositionLabel } from "@/lib/article-view";
import type { Article } from "@/lib/articles";
import { resolveAdjacentImageIndex } from "@/lib/prompt-preview";

type ArticleReaderDialogProps = {
  article: Article | null;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

function articleImageUrl(articleId: string, imageId: string) { return `/api/articles/${encodeURIComponent(articleId)}/images/${encodeURIComponent(imageId)}/file`; }

function ArticleImage({ article, image, alt }: { article: Article; image: Article["images"][number]; alt: string }) {
  return <img alt={alt} src={articleImageUrl(article.id, image.id)} />;
}

function ArticleSourceLink({ sourceUrl }: { sourceUrl: string }) {
  if (!sourceUrl) return null;
  return <a className="article-source-link" href={sourceUrl} rel="noreferrer" target="_blank">查看来源 <span aria-hidden="true">↗</span></a>;
}

function ArticleReaderActions({ article }: { article: Article }) {
  const [openingFolder, setOpeningFolder] = useState(false);
  const [folderError, setFolderError] = useState("");

  async function openFolder() {
    setOpeningFolder(true);
    setFolderError("");
    try {
      await revealArticleFolder(article.id);
    } catch (error) {
      setFolderError(error instanceof Error ? error.message : "无法打开文章文件夹");
    } finally {
      setOpeningFolder(false);
    }
  }

  return <div className="article-reader-copy-action-area">
    {folderError ? <p className="article-reader-folder-error" role="alert">{folderError}</p> : null}
    <div aria-label="文章详情操作" className="article-reader-copy-actions" role="group">
      <ArticleSourceLink sourceUrl={article.sourceUrl} />
      <LocalOnly><button aria-label="打开文章文件夹" className="reader-action-button article-folder-open-button" disabled={openingFolder} onClick={() => void openFolder()} type="button">
        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M3.5 7.5h6l1.8 2h9.2v8.8a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2V7.5Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M12 13.5h5m-2.5-2.5v5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
        <span>{openingFolder ? "打开中…" : "打开文件夹"}</span>
      </button></LocalOnly>
    </div>
  </div>;
}

function CarouselReader({ article, titleId }: { article: Article; titleId: string }) {
  const [activeImageId, setActiveImageId] = useState(article.images[0]?.id ?? "");
  const carouselItems = article.images.map((image, index) => ({
    id: image.id,
    src: articleImageUrl(article.id, image.id),
    alt: `${article.title}，第 ${index + 1} 张`,
  }));
  const positionLabel = articleCarouselPositionLabel(carouselItems.map((item) => item.id), activeImageId);

  const changeImage = useCallback((direction: -1 | 1) => {
    setActiveImageId((currentId) => {
      const currentIndex = article.images.findIndex((image) => image.id === currentId);
      return article.images[resolveAdjacentImageIndex(article.images.length, currentIndex, direction)]?.id ?? currentId;
    });
  }, [article.images]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        changeImage(-1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        changeImage(1);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [changeImage]);

  if (!carouselItems.length) return <div className="article-reader-empty"><strong>轮播还没有图片</strong><p>返回编辑器上传图片后，即可在这里预览阅读效果。</p></div>;
  return <div className="article-carousel-reader">
    <section aria-label="轮播图片" className="article-carousel-media">
      <div className="article-carousel-main">
        <ImageCarousel activeId={activeImageId} ariaLabel="文章图片轮播" items={carouselItems} onActiveChange={setActiveImageId} variant="preview" />
        <span className="article-carousel-position" role="status">{positionLabel}</span>
        {carouselItems.length > 1 ? <>
          <button aria-label="查看上一张图片" className="article-carousel-nav" data-direction="previous" onClick={() => changeImage(-1)} type="button">‹</button>
          <button aria-label="查看下一张图片" className="article-carousel-nav" data-direction="next" onClick={() => changeImage(1)} type="button">›</button>
        </> : null}
      </div>
    </section>
    <section className="article-carousel-copy"><p className="eyebrow">IMAGE CAROUSEL</p><h2 id={titleId}>{article.title}</h2>{article.summary ? <p className="article-reader-summary">{article.summary}</p> : null}<p className="article-carousel-caption">{article.caption || "尚未填写这组图片的说明。"}</p><ArticleReaderActions article={article} /></section>
  </div>;
}

export default function ArticleReaderDialog({ article, onClose, returnFocusRef }: ArticleReaderDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  if (!article) return null;
  return <DialogSurface dismissible className={`article-reader-dialog${article.type === "carousel" ? " article-carousel-reader-dialog" : ""}`} describedBy={descriptionId} labelledBy={titleId} onRequestClose={onClose} open returnFocusRef={returnFocusRef} size="wide">
    <div id={descriptionId} className="sr-only">阅读 {article.title}</div>
    {article.type === "carousel" ? <CarouselReader article={article} key={article.id} titleId={titleId} /> : <article className="article-long-reader"><header><h1 id={titleId}>{article.title}</h1>{article.summary ? <p>{article.summary}</p> : null}</header><div className="article-long-copy">{article.body ? article.body.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>) : <p className="article-reader-muted">正文尚未填写。</p>}</div><ArticleReaderActions article={article} />{article.images.length ? <div aria-label="文章配图" className="article-long-images">{article.images.map((image, index) => <figure key={image.id}><ArticleImage alt={`${article.title}配图 ${index + 1}`} article={article} image={image} /></figure>)}</div> : null}</article>}
  </DialogSurface>;
}
