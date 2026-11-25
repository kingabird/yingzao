import { SYSTEM_SECTIONS } from "@/lib/product-sections";
import Link from "next/link";
import "../section-list.css";

const stateLabels = { available: "可用", planned: "计划中", "not-connected": "未连接" };

export default function SystemPage() {
  return (
    <main className="section-list-page">
      <header className="section-list-header">
        <p className="eyebrow">SYSTEM</p>
        <h1>系统</h1>
        <p>服务状态将以明确的检查结果为准，不显示未经验证的在线状态。</p>
      </header>
      <section aria-label="系统功能列表" className="section-list">
        {SYSTEM_SECTIONS.map((item) => {
          const content = <><div><h2>{item.title}</h2><p>{item.description}</p></div><span className="section-state" data-state={item.state}>{stateLabels[item.state]}</span></>;
          return item.href ? <Link className="section-list-row section-list-row-link" href={item.href} key={item.id}>{content}</Link> : <article className="section-list-row" key={item.id}>{content}</article>;
        })}
      </section>
    </main>
  );
}
