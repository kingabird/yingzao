import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getWeeklyReview, type WeeklyReview, type WeeklyReviewStatus } from "@/lib/weekly-reviews";
import "../weekly-reviews.css";

export const dynamic = "force-dynamic";

const statusLabels: Record<WeeklyReviewStatus, string> = { verified: "已核验", partial: "部分核验", unverified: "未核验" };

function inlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\([^\s)]+\))/g);
  return parts.map((part, index) => {
    const match = /^\[([^\]]+)\]\(([^\s)]+)\)$/.exec(part);
    if (!match) return part;
    const href = match[2];
    return /^https?:\/\//.test(href) ? <a href={href} key={index} rel="noreferrer" target="_blank">{match[1]}</a> : match[1];
  });
}

function MarkdownBody({ source }: { source: string }) {
  if (!source) return <p className="weekly-review-empty-body">这份回顾尚未包含正文。</p>;
  return <div className="weekly-review-body">{source.split(/\n{2,}/).map((block, index) => {
    if (/^```/.test(block)) return <pre key={index}><code>{block.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "")}</code></pre>;
    const heading = /^(#{1,3})\s+(.+)$/.exec(block);
    if (heading) {
      const Tag = `h${heading[1].length}` as "h1" | "h2" | "h3";
      return <Tag key={index}>{inlineMarkdown(heading[2])}</Tag>;
    }
    const unordered = block.split("\n").filter((line) => /^[-*]\s+/.test(line));
    if (unordered.length === block.split("\n").length) return <ul key={index}>{unordered.map((line, itemIndex) => <li key={itemIndex}>{inlineMarkdown(line.replace(/^[-*]\s+/, ""))}</li>)}</ul>;
    const ordered = block.split("\n").filter((line) => /^\d+\.\s+/.test(line));
    if (ordered.length === block.split("\n").length) return <ol key={index}>{ordered.map((line, itemIndex) => <li key={itemIndex}>{inlineMarkdown(line.replace(/^\d+\.\s+/, ""))}</li>)}</ol>;
    return <p key={index}>{inlineMarkdown(block)}</p>;
  })}</div>;
}

function displayGeneratedAt(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(value));
}

export default async function WeeklyReviewPage({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  let review: WeeklyReview | undefined;
  try {
    review = await getWeeklyReview(week);
  } catch {
    return <main className="weekly-reviews-page"><Link className="weekly-review-back" href="/weekly-reviews">← 返回每周回顾</Link><section className="weekly-reviews-empty"><h1>无法读取此回顾</h1><p>文件格式未通过校验，因此没有展示其内容。</p></section></main>;
  }
  if (!review) notFound();

  return <main className="weekly-reviews-page weekly-review-detail"><Link className="weekly-review-back" href="/weekly-reviews">← 返回每周回顾</Link><header className="weekly-review-detail-header"><span className="weekly-review-week">{review.week}</span><h1>{review.title}</h1><p className="weekly-review-summary">{review.summary}</p><dl><div><dt>生成时间</dt><dd><time dateTime={review.generatedAt}>{displayGeneratedAt(review.generatedAt)}</time></dd></div><div><dt>覆盖范围</dt><dd>{review.coverage}</dd></div><div><dt>状态</dt><dd><span data-status={review.status}>{statusLabels[review.status]}</span></dd></div></dl></header><section className="weekly-review-at-a-glance" aria-label="本周重点"><div><span>本周亮点</span><ul>{review.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul></div><div className="weekly-review-next-action"><span>下周重点</span><p>{review.nextAction}</p></div></section><MarkdownBody source={review.body} /></main>;
}
