import Link from "next/link";
import { readRadarFeedback, readRadarReports } from "@/lib/topic-radar";
import { xhsQueriesForDate } from "@/lib/topic-radar-xhs";
import TopicRadarClient from "./topic-radar-client";
import XhsSource from "./xhs-source";
import "./topic-radar.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "选题雷达 · 映造" };

export default async function TopicRadarPage({ searchParams }: { searchParams: Promise<{ report?: string }> }) {
  const { report: requested } = await searchParams;
  let data;
  try {
    const [library, feedback] = await Promise.all([readRadarReports(), readRadarFeedback()]);
    data = { ...library, feedback };
  } catch {
    return <main className="radar-page"><h1>选题雷达</h1><p role="alert">暂时无法读取选题简报或标记，已有内容未被修改。</p><Link className="radar-button" href="/topic-radar">重新加载</Link></main>;
  }
  const selected = requested ? data.reports.find((entry) => entry.id === requested) : data.reports[0];
  // eslint-disable-next-line react-hooks/purity -- This force-dynamic Server Component reads the current week once per request, never during a client render.
  const now = Date.now();
  const weekday = (new Date(now + 8 * 60 * 60 * 1000).getUTCDay() + 6) % 7;
  const monday = now - weekday * 24 * 60 * 60 * 1000;
  return <main className="radar-page">
    <header className="radar-header"><div><p className="radar-eyebrow">TOPIC RADAR</p><h1>选题雷达</h1></div>
      {data.reports.length > 1 && <details className="radar-history" key={selected?.id ?? "missing"}><summary>历史简报 <span>{data.reports.length}</span></summary><nav aria-label="历史简报">{data.reports.map((entry) => <Link aria-current={entry.id === selected?.id ? "page" : undefined} href={`/topic-radar?report=${entry.id}`} key={entry.id}>{entry.title}</Link>)}</nav></details>}
      <dl className="radar-weekly-keywords" aria-label="每日运行关键词">
        {["周一", "周二", "周三", "周四", "周五", "周六", "周日"].map((day, index) => <div key={day}>
          <dt>{day}</dt><dd>{xhsQueriesForDate(monday + index * 24 * 60 * 60 * 1000).join(" · ")}</dd>
        </div>)}
      </dl>
    </header>
    {data.invalidFiles.length > 0 && <p className="radar-notice" role="alert">有 {data.invalidFiles.length} 份简报未通过校验，已跳过；其余简报仍可查看。</p>}
    {selected ? <TopicRadarClient key={selected.id} report={selected} initialFeedback={data.feedback} collectionCache={<XhsSource />} /> : <><section className="radar-empty"><h2>{requested ? "这份简报不存在" : "还没有选题简报"}</h2><p>{requested ? "可以返回查看最新简报。" : "完成一次检索并校验后，选题与来源会显示在这里。"}</p>{requested && <Link className="radar-button" href="/topic-radar">查看最新简报</Link>}</section><section className="radar-section" aria-label="独立采集缓存"><XhsSource /></section></>}
  </main>;
}
