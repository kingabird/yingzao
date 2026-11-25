import { radarBatchStats, REVIEW_LABELS, type RadarReport, type RadarReview } from "@/lib/topic-radar-schema";
import { radarSourceLink } from "@/lib/topic-radar-source-link";
import { isOwnRadarSource } from "@/lib/topic-radar-exclusions";

export const radarDate = (value: string) => new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(value));

export function ReviewStatus({ review }: { review?: RadarReview }) {
  return <span className="radar-review">{review ? REVIEW_LABELS[review.level] : "核对状态未记录"}</span>;
}

export function BatchOverview({ report }: { report: RadarReport }) {
  const batch = report.batch;
  if (!batch) return <section className="radar-batch" aria-label="采集概况"><h3>采集概况</h3><p>这份历史简报未记录采集批次。搜索词、实际排序、时间筛选及原始样本数量无法追溯，不使用最新缓存补算。</p></section>;
  const stats = radarBatchStats(batch);
  const excluded = new Set(batch.queries.flatMap((query) => query.samples).filter(isOwnRadarSource).map((sample) => sample.id)).size;
  return <section className="radar-batch" aria-label="采集概况">
    <div className="radar-section-heading"><h3>采集概况</h3><span>{batch.source} · 批次 {batch.id}</span></div>
    <div className="radar-stats"><span><strong>{stats.raw}</strong> 条原始样本</span><span><strong>{stats.unique}</strong> 条去重样本</span><span><strong>{stats.raw - stats.unique}</strong> 条跨词重复</span></div>
    {excluded > 0 && <p>{excluded} 条去重样本来自自有账号，已排除出选题筛选；其余 {stats.unique - excluded} 条可参与筛选。</p>}
    <div className="radar-query-grid">{batch.queries.map((query) => <div className="radar-query-summary" key={query.keyword}>
      <h4>{query.keyword}<span>{query.samples.length} 条</span></h4>
      <p>采集于 {radarDate(query.observedAt)}</p>
      <dl><div><dt>实际排序</dt><dd>{query.sort ?? "未记录"}</dd></div><div><dt>时间范围</dt><dd>{query.period ?? "未记录"}</dd></div><div><dt>采集状态</dt><dd>{({ completed: "已完成", partial: "部分完成", failed: "未获取结果" })[query.status]}</dd></div></dl>
      {query.issue && <p className="radar-query-issue">{query.issue}</p>}
    </div>)}</div>
    <p>样本数量按这份简报保存的记录统计。搜索结果不是全站排名，点赞不代表增长率。</p>
  </section>;
}

export function BatchSamples({ report }: { report: RadarReport }) {
  const batch = report.batch;
  if (!batch) return <section className="radar-section" aria-label="本批原始样本"><h2>原始样本</h2><p className="radar-section-note">这份历史简报未保存对应批次的原始样本，可在选题卡中查看已有来源。</p></section>;
  const stats = radarBatchStats(batch);
  return <section className="radar-section" aria-label="本批原始样本">
    <details className="radar-batch-samples"><summary>原始样本 · {stats.raw} 条记录 / {stats.unique} 条去重样本</summary>
      <p className="radar-section-note">保留采集时的顺序和显示值；跨词重复样本仍保留，便于追溯。此列表不随选题筛选变化。</p>
      {batch.queries.map((query) => <section className="radar-sample-query" key={query.keyword}>
        <h3>{query.keyword}</h3>
        {query.samples.length === 0 && <p>本关键词没有保存样本。{query.issue}</p>}
        <ol className="radar-sample-list">{query.samples.map((sample) => {
          const link = radarSourceLink(sample.url, sample.title);
          const topics = report.topics.filter((topic) => topic.sampleIds?.includes(sample.id));
          return <li key={sample.id} id={`sample-${query.keyword}-${sample.id}`}>
            <a href={link.href} target="_blank" rel="noopener noreferrer">{sample.title}{link.searchFallback ? " · 按标题查找" : ""} ↗</a>
            <p>{sample.author} · 点赞显示 {sample.likes ?? "未显示"} · 发布显示 {sample.publishedAt ?? "未显示"}{sample.publishedAt && /^\d{2}-\d{2}$/.test(sample.publishedAt) ? "（年份未注明）" : ""}</p>
            {isOwnRadarSource(sample) && <p>自有账号 · 已排除，不参与选题筛选</p>}
            <ReviewStatus review={sample.review} />
            {sample.review && <p>{sample.review.note} · 核对于 {radarDate(sample.review.checkedAt)}</p>}
            <p>{topics.length ? `关联选题：${topics.map((topic) => topic.title).join("、")}` : "未关联本期选题"}</p>
            {link.searchFallback && <p>原链接缺少访问参数，需按标题及作者查找。</p>}
          </li>;
        })}</ol>
      </section>)}
    </details>
  </section>;
}
