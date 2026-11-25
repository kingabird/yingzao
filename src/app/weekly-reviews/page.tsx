import Link from "next/link";
import { readWeeklyReviews, type WeeklyReviewStatus } from "@/lib/weekly-reviews";
import "./weekly-reviews.css";

export const dynamic = "force-dynamic";

const statusLabels: Record<WeeklyReviewStatus, string> = { verified: "已核验", partial: "部分核验", unverified: "未核验" };

function displayGeneratedAt(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(value));
}

export default async function WeeklyReviewsPage() {
  const { reviews, invalidFiles } = await readWeeklyReviews();

  return (
    <main className="weekly-reviews-page">
      <header className="weekly-reviews-header"><h1>每周回顾</h1><p>由 Codex 自动任务写入本地 Markdown；这里仅展示已成功读取的文件。</p></header>
      {invalidFiles.length ? <p className="weekly-reviews-warning">有 {invalidFiles.length} 份文件无法读取，未纳入回顾列表。</p> : null}
      {reviews.length ? <section aria-label="每周回顾列表" className="weekly-reviews-list">{reviews.map((review) => <Link className="weekly-review-row" href={`/weekly-reviews/${review.week}`} key={review.week}><div><span className="weekly-review-week">{review.week}</span><h2>{review.title}</h2><p className="weekly-review-summary">{review.summary}</p><small>{review.coverage}</small></div><div className="weekly-review-meta"><span data-status={review.status}>{statusLabels[review.status]}</span><time dateTime={review.generatedAt}>{displayGeneratedAt(review.generatedAt)}</time></div></Link>)}</section> : <section className="weekly-reviews-empty"><h2>尚无每周回顾</h2><p>Codex 自动任务写入 `data/weekly-reviews/YYYY-Www.md` 后，已完成的回顾会显示在这里。</p></section>}
    </main>
  );
}
