import { AI_TOOLS } from "@/lib/product-sections";
import { localFeaturesEnabled } from "@/lib/deployment";
import { configuredQwenRoot } from "@/lib/video-narration";
import Link from "next/link";
import "../section-list.css";

export const dynamic = "force-dynamic";

export default function ToolsPage() {
  const narrationConfigured = localFeaturesEnabled() && Boolean(configuredQwenRoot());
  return (
    <main className="section-list-page">
      <header className="section-list-header">
        <p className="eyebrow">AI TOOLS</p>
        <h1>AI 工具</h1>
        <p>按创作任务选择工具，在独立工作区中完成生成、试听与下载。</p>
      </header>
      <section aria-label="AI 工具列表" className="section-list">
        {AI_TOOLS.filter((item) => item.id !== "text-to-speech" || localFeaturesEnabled()).map((item) => {
          const state = item.id === "text-to-speech" && !narrationConfigured ? "not-connected" : item.state;
          const content = <><div><h2>{item.title}</h2><p>{item.description}</p></div><span className="section-state" data-state={state}>{state === "available" ? "打开工具" : "未连接"}</span></>;
          return item.href ? <Link className="section-list-row section-list-row-link" href={item.href} key={item.id}>{content}</Link> : <article className="section-list-row" key={item.id}>{content}</article>;
        })}
      </section>
    </main>
  );
}
