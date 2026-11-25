import Link from "next/link";
import type { VideoProject } from "@/lib/videos";
import { VIDEO_PROJECTS } from "@/lib/videos";

type WorkflowStage = { label: string; detail: string; state: "active" | "ready" | "idle" };
type Job = { title: string; detail: string; progress: number };
type Service = { name: string; model: string; status: "未检测" | "未连接"; latency: "—" };

const workflowStages: readonly WorkflowStage[] = [
  { label: "项目概览", detail: "当前工作区", state: "active" },
  { label: "脚本与分镜", detail: "12 个镜头", state: "ready" },
  { label: "视觉生成", detail: "3 个静态示例任务", state: "ready" },
  { label: "旁白与字幕", detail: "静态示例数据", state: "idle" },
  { label: "剪辑与导出", detail: "尚未开始", state: "idle" },
];

const generationJobs: readonly Job[] = [
  { title: "示例镜头 03 · 云层散射", detail: "静态示例 · 画面版本 2 / 4", progress: 64 },
  { title: "示例旁白草稿 · 第一段", detail: "静态示例 · 本地 TTS 未连接", progress: 41 },
];

const services: readonly Service[] = [
  { name: "Qwen3-ASR", model: "0.6B · MLX", status: "未检测", latency: "—" },
  { name: "Qwen3-TTS", model: "0.6B · CustomVoice", status: "未检测", latency: "—" },
  { name: "视觉生成", model: "等待接入", status: "未连接", latency: "—" },
];

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3 8h9M8.5 3.5 13 8l-4.5 4.5" /></svg>;
}

function SparkIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m8 1 .9 4.1L13 6l-4.1.9L8 11l-.9-4.1L3 6l4.1-.9L8 1ZM12.5 10l.5 2 .5-2 2-.5-2-.5-.5-2-.5 2-2 .5 2 .5Z" /></svg>;
}

export default function VideoWorkspace({ project }: { project: VideoProject }) {
  return (
    <main className="shell video-workspace-shell">
      <aside className="sidebar" aria-label="制作流程">
        <Link href="/" className="brand" aria-label="返回映造首页">
          <span className="brand-mark">映</span><span>映造</span>
        </Link>
        <p className="eyebrow">AI VIDEO WORKSPACE</p>
        <nav>
          <p className="nav-label">制作流程</p>
          <ul className="workflow-list">
            {workflowStages.map((stage, index) => (
              <li key={stage.label} className={stage.state === "active" ? "is-active" : ""}>
                <button type="button" className="workflow-item">
                  <span className="workflow-index">0{index + 1}</span>
                  <span><strong>{stage.label}</strong><small>{stage.detail}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="sidebar-foot"><span className="pulse-dot" />本地模式 · 演示数据</div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div><p className="eyebrow">片场入口 / WORKBENCH</p><h1>把一个想法，剪成一段影像。</h1></div>
          <button type="button" className="primary-button">新建项目 <ArrowIcon /></button>
        </header>

        <section className="feature-panel" aria-labelledby="project-heading">
          <div className="feature-copy">
            <p className="eyebrow">CURRENT PROJECT</p>
            <h2 id="project-heading">{project.title}</h2>
            <p>从旁白、分镜到画面与字幕，所有素材都在同一个制作节奏里。</p>
            <div className="project-meta"><span>{project.category}</span><span>{project.aspectRatio}</span><span>{project.duration}</span></div>
            <Link className="back-to-videos" href="/videos">← 返回视频列表</Link>
          </div>
          <div className="storyboard" aria-label="当前项目分镜预览"><div className="story-frame frame-sun"><span>01</span></div><div className="story-frame frame-cloud"><span>02</span></div><div className="story-frame frame-ray"><span>03</span></div><div className="story-frame frame-sky"><span>04</span></div></div>
          <div className="project-progress"><span>制作进度</span><strong>{project.progress}%</strong><div className="progress-track"><i style={{ width: `${project.progress}%` }} /></div><small>下一步：{project.nextStep}</small></div>
        </section>

        <div className="content-grid">
          <section className="panel recent-panel" aria-labelledby="recent-heading">
            <div className="panel-head"><div><p className="eyebrow">PROJECTS</p><h2 id="recent-heading">最近片场</h2></div><Link href="/videos" className="text-button">查看全部 <ArrowIcon /></Link></div>
            <div className="project-list">{VIDEO_PROJECTS.map((video) => <Link className="project-row" href={`/videos/${video.id}`} key={video.id}><div className={`thumb ${video.color}`}><span>{video.title.slice(0, 1)}</span></div><div className="project-info"><h3>{video.title}</h3><p>{video.category} · {video.duration}</p><div className="mini-progress"><i style={{ width: `${video.progress}%` }} /></div></div><strong>{video.progress}%</strong></Link>)}</div>
          </section>
          <section className="panel queue-panel" aria-labelledby="queue-heading"><div className="panel-head"><div><p className="eyebrow">STATIC EXAMPLE / RENDER QUEUE</p><h2 id="queue-heading">静态生成队列示例</h2></div><span className="queue-count">示例</span></div>{generationJobs.map((job) => <article className="job-row" key={job.title}><div className="job-glyph"><SparkIcon /></div><div><h3>{job.title}</h3><p>{job.detail}</p><div className="mini-progress orange"><i style={{ width: `${job.progress}%` }} /></div></div><strong>{job.progress}%</strong></article>)}<button type="button" className="queue-action">查看静态队列示例 <ArrowIcon /></button></section>
        </div>
      </section>

      <aside className="inspector" aria-label="本地服务状态"><div className="inspector-head"><p className="eyebrow">LOCAL SERVICES</p><span className="live-state"><i />3 项配置</span></div><h2>模型状态</h2><p className="inspector-intro">仅显示本机已配置服务。当前为界面演示，尚未连接运行时。</p><div className="service-list">{services.map((service) => <article className="service-card" key={service.name}><div className="service-top"><span className="status-dot neutral" /><span>{service.status}</span><button type="button" aria-label={`查看 ${service.name} 详情`} className="more-button">•••</button></div><h3>{service.name}</h3><p>{service.model}</p><dl><div><dt>响应</dt><dd>{service.latency}</dd></div><div><dt>运行</dt><dd>{service.status}</dd></div></dl></article>)}</div><button type="button" className="secondary-button">管理本地服务 <ArrowIcon /></button><div className="inspector-foot"><span className="pulse-dot" />服务状态尚未检测</div></aside>
    </main>
  );
}
