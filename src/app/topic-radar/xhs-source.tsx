import { readXhsState } from "@/lib/topic-radar-xhs";
import { radarSourceLink } from "@/lib/topic-radar-source-link";
import { isOwnRadarSource } from "@/lib/topic-radar-exclusions";

function date(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

export default async function XhsSource() {
  let state;
  try { state = await readXhsState(); }
  catch { return <p className="radar-notice" role="alert">小红书采集记录暂时无法读取；下方已生成的简报仍可查看。</p>; }
  const paused = ["login-required", "restricted", "failed"].includes(state.status);
  const latest = [...new Map(state.snapshots.map((snapshot) => [snapshot.query, snapshot])).values()];
  return <details className="radar-xhs">
    <summary>小红书搜索样本 · {paused ? "已暂停，需人工检查" : state.status === "running" ? "采集中" : latest.length ? `${latest.reduce((sum, page) => sum + page.rows.length, 0)} 条已缓存` : "等待首次采集"}</summary>
    <p>{state.message}。每轮最多 3 个关键词、每词最多 5 条；不翻页、不滚动补量。</p>
    <p>采集计划：每天北京时间 09:00；关键词之间间隔 30 秒。{paused ? "当前已暂停，需人工检查后恢复。" : "同一天的定时任务不会重复采集。"}</p>
    {state.lastScheduledDate && <p>最近定时采集日期：{state.lastScheduledDate}</p>}
    <p>以下为搜索页卡片显示值，未读取正文或图片；点赞不是增长率，缺失数据不按零计算。缺少完整访问链接的样本提供标题搜索，需在小红书核对作者后打开原笔记。</p>
    {latest.map((snapshot) => <section className="radar-xhs-query" key={snapshot.query}>
      <h2><a href={snapshot.searchUrl} target="_blank" rel="noopener noreferrer">{snapshot.query} · 原搜索页 ↗</a></h2>
      <p>观察于 {date(snapshot.observedAt)} · 个性化搜索样本，非全站排名</p>
      <ul>{snapshot.rows.map((row) => { const link = radarSourceLink(row.url, row.title); return <li key={row.id}>
        <a href={link.href} target="_blank" rel="noopener noreferrer">{row.title}{link.searchFallback ? " · 按标题查找" : ""} ↗</a>
        <span>{row.author} · 点赞显示 {row.likes ?? "未显示"} · 发布显示 {row.publishedText ?? "未显示"}{row.publishedText && /^\d{2}-\d{2}$/.test(row.publishedText) ? "（年份未注明）" : ""}</span>
        {isOwnRadarSource(row) && <span>自有账号 · 已排除，不参与选题筛选</span>}
      </li>; })}</ul>
    </section>)}
  </details>;
}
