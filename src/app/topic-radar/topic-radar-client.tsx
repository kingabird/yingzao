"use client";

import { useRef, useState, type ReactNode } from "react";
import { FEEDBACK_LABELS, SIGNAL_LABELS, TOPIC_CATEGORIES, REVIEW_LABELS, type RadarReport, type RadarTopic, type TopicFeedback } from "@/lib/topic-radar-schema";
import { radarSourceLink } from "@/lib/topic-radar-source-link";
import { selectRadarTopics } from "@/lib/topic-radar-exclusions";
import { BatchOverview, BatchSamples, ReviewStatus } from "./batch-details";

const displayDate = (value: string) => new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" }).format(new Date(value));

function topicText(topic: RadarTopic) {
  return `${topic.title}\n${topic.placement === "backup" ? `备选方向；暂缓理由：${topic.backupReason}\n` : ""}\n推荐理由：${topic.rationale}\n创作切口：${topic.angle}\n形式：${topic.format}\n\n试做画面：\n${topic.shots.map((shot, index) => `${index + 1}. ${shot}`).join("\n")}\n\n来源：\n${topic.sources.map((source) => { const link = radarSourceLink(source.url, source.title); return `${source.publisher} · ${source.title}\n${link.searchFallback ? "按标题查找（缺少完整笔记链接，请核对作者）：" : ""}${link.href}\n依据：${source.evidence}\n发布：${source.publishedAt}；观察周期：${source.period}；范围：${source.region}\n观察时间：${source.observedAt}\n核对状态：${source.review ? `${REVIEW_LABELS[source.review.level]}；${source.review.note}；${source.review.checkedAt}` : "未记录"}`; }).join("\n\n")}\n\n创作切口为 AI 建议，不代表平台热度结论。`;
}

export default function TopicRadarClient({ report: originalReport, initialFeedback, collectionCache }: { report: RadarReport; initialFeedback: Record<string, TopicFeedback>; collectionCache?: ReactNode }) {
  const selection = selectRadarTopics(originalReport);
  const report = { ...originalReport, topics: selection.topics };
  const [category, setCategory] = useState("全部方向");
  const [view, setView] = useState("全部选题");
  const [feedback, setFeedback] = useState(initialFeedback);
  const [pending, setPending] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const filtered = report.topics.filter((topic) => (category === "全部方向" || topic.category === category) && (view === "全部选题" || (view === "未标记" ? !feedback[topic.key] : feedback[topic.key] === view)));
  const sourceCount = new Set(report.topics.flatMap((topic) => topic.sources.map((source) => source.url))).size;
  const categories = TOPIC_CATEGORIES.filter((item) => report.topics.some((topic) => topic.category === item));
  const priorityCount = report.topics.filter((topic) => topic.placement !== "backup").length;
  const backupCount = report.topics.length - priorityCount;
  const activeFilters = [category === "全部方向" ? null : category, view === "全部选题" ? null : view === "未标记" ? view : FEEDBACK_LABELS[view as TopicFeedback]].filter(Boolean);
  const collectionGaps = report.batch ? [
    report.batch.queries.some((query) => !query.sort || !query.period) ? "排序或时间范围未完整记录" : null,
    report.batch.queries.some((query) => query.status !== "completed") ? "部分关键词未完整采集" : null,
  ].filter(Boolean).join("；") : "历史简报未记录采集批次";

  async function mark(topic: RadarTopic, status: TopicFeedback) {
    if (savingRef.current) return;
    savingRef.current = true;
    setPending(topic.key);
    setNotice(null);
    try {
      const response = await fetch("/api/topic-radar/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reportId: report.id, key: topic.key, status: feedback[topic.key] === status ? null : status }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "标记未保存，请重试");
      setFeedback(body.feedback);
      setNotice({ text: `“${topic.title}”的标记已保存`, error: false });
    } catch (error) { setNotice({ text: error instanceof Error ? error.message : "标记未保存，请重试", error: true }); }
    finally { savingRef.current = false; setPending(null); }
  }

  async function copy(topic: RadarTopic) {
    try {
      await navigator.clipboard.writeText(topicText(topic));
      setNotice({ text: "已复制选题、试做画面和来源", error: false });
    } catch { setNotice({ text: "无法复制，请展开卡片后手动选择文本", error: true }); }
  }

  return <>
    <div className="radar-edition" aria-label="本期简报"><p>{report.title}</p><time dateTime={report.generatedAt}>{displayDate(report.generatedAt)}</time></div>
    <div className="radar-toolbar">
      <div className="radar-results-bar"><p role="status">显示 {filtered.length} / {report.topics.length} 个选题</p><span>AI 创作建议 · 非热榜</span></div>
      <details className="radar-filters"><summary>筛选选题{activeFilters.length > 0 && <span> · {activeFilters.join(" / ")}</span>}</summary><div className="radar-filter-options">
        <div role="group" aria-label="选题方向"><span>方向</span>{["全部方向", ...categories].map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div>
        <div role="group" aria-label="选题标记"><span>标记</span>{[["全部选题", "全部选题"], ["未标记", "未标记"], ...Object.entries(FEEDBACK_LABELS)].map(([value, label]) => <button type="button" key={value} aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>)}</div>
      </div></details>
    </div>
    {notice && <p className="radar-notice" data-error={notice.error} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    {(["priority", "backup"] as const).map((placement) => {
      const topics = filtered.filter((topic) => (topic.placement ?? "priority") === placement);
      const label = placement === "priority" ? "优先选题" : "备选方向";
      if (!topics.length) return null;
      return <section className="radar-section radar-topics" data-placement={placement} aria-label={label} key={placement}>
      {placement === "backup" && <div className="radar-section-heading"><h2>{label}<span>{topics.length}</span></h2></div>}
      <div className="radar-grid">{topics.map((topic) => <article className="radar-card" key={topic.key} aria-labelledby={`title-${topic.key}`}>
        <div className="radar-card-content">
        <div className="radar-card-meta"><span>{topic.category}</span><span>{topic.placement === "backup" ? "备选" : "本期精选"}</span></div>
        <h3 className="radar-topic-title" id={`title-${topic.key}`}>{topic.title}</h3>
        <p className="radar-format">{topic.format}</p>
        <div className="radar-angle"><p>{topic.angle}</p></div>
        {topic.placement === "backup" && <p className="radar-backup-reason"><strong>暂缓理由</strong>{topic.backupReason}</p>}
        </div>
        <div className="radar-card-tools">
        <details className="radar-shots"><summary>试做方案<span>{topic.shots.length} 个画面</span></summary><p className="radar-rationale"><strong>推荐理由</strong>{topic.rationale}</p><h4>试做画面</h4><ol>{topic.shots.map((shot) => <li key={shot}>{shot}</li>)}</ol><p className="radar-keywords">{topic.keywords.join(" · ")}</p></details>
        <details className="radar-sources"><summary><span>来源依据 · {topic.sources.length}</span><span className="radar-review-summary" aria-label="来源核对状态">{[...new Set(topic.sources.map((source) => source.review ? REVIEW_LABELS[source.review.level] : "核对状态未记录"))].join(" / ")}</span></summary><p className="radar-section-note">{SIGNAL_LABELS[topic.signal]}</p>{topic.sources.map((source) => { const link = radarSourceLink(source.url, source.title); return <div className="radar-source" key={source.url}>
          <a href={link.href} target="_blank" rel="noreferrer">{source.publisher} · {source.title}{link.searchFallback ? " · 按标题查找" : ""} ↗</a>
          {link.searchFallback && <p>原记录缺少完整访问链接，此处打开标题搜索；请核对作者后进入对应笔记。</p>}
          <p>{source.evidence}</p>
          <ReviewStatus review={source.review} />
          {source.review && <p>{source.review.note}</p>}
          <dl>{source.author && <div><dt>作者</dt><dd>{source.author}</dd></div>}{source.likes !== undefined && <div><dt>点赞显示</dt><dd>{source.likes ?? "未显示"}</dd></div>}<div><dt>发布</dt><dd>{source.publishedAt}</dd></div><div><dt>观察周期</dt><dd>{source.period}</dd></div><div><dt>覆盖范围</dt><dd>{source.region}</dd></div><div><dt>观察时间</dt><dd>{displayDate(source.observedAt)}</dd></div>{source.review && <div><dt>核对时间</dt><dd>{displayDate(source.review.checkedAt)}</dd></div>}</dl>
        </div>; })}</details>
        <footer className="radar-card-footer"><div role="group" aria-label={`${topic.title}的标记`}>{Object.entries(FEEDBACK_LABELS).map(([value, label]) => <button type="button" key={value} disabled={pending !== null} aria-pressed={feedback[topic.key] === value} onClick={() => mark(topic, value as TopicFeedback)}>{label}</button>)}</div><button type="button" onClick={() => copy(topic)}>复制选题</button></footer>
        {pending === topic.key && <p role="status">正在保存标记…</p>}
        </div>
      </article>)}</div>
    </section>;
    })}
    {report.topics.length === 0 && <section className="radar-empty"><h2>本期暂无合格选题</h2><p>可查看历史简报，或展开采集记录了解本期范围。</p></section>}
    {filtered.length === 0 && report.topics.length > 0 && <section className="radar-empty"><h2>当前筛选下没有选题</h2><p>试试其他方向，或返回全部选题。</p><button type="button" onClick={() => { setCategory("全部方向"); setView("全部选题"); }}>清除筛选</button></section>}
    <details className="radar-method"><summary><span>采集记录与范围</span><span>简报说明、原始样本与缓存</span></summary>
      <p className="radar-coverage">{report.coverage}</p>
      {selection.excluded.length > 0 && <p>已排除 {selection.excluded.length} 个引用自有账号的选题。</p>}
      {collectionGaps && <p className="radar-collection-gap">{collectionGaps}</p>}
      <p>{selection.excluded.length ? `排除自有账号后，当前保留 ${priorityCount} 个优先选题和 ${backupCount} 个备选方向。` : report.summary}</p>
      <p>{sourceCount} 个来源链接 · “想做”等标记保存到映造本地，重复点击可取消。</p>
      <BatchOverview report={report} /><ul>{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
      <BatchSamples report={report} />
      {collectionCache && <section className="radar-section" aria-label="独立采集缓存"><h3>采集器状态与最新缓存</h3><p className="radar-section-note">以下缓存独立于当前简报，可能来自不同采集批次。</p>{collectionCache}</section>}
    </details>
  </>;
}
