import Link from "next/link";
import {
  buildHomeOverview,
  resolveArticleHomePreview,
  resolveVideoHomePreview,
  type HomeItem,
} from "@/lib/home-overview";
import { readPromptLibrary } from "@/lib/prompts";
import { listArticles } from "@/lib/articles";
import { readVideoProjects } from "@/lib/video-projects";
import { readWeeklyReviews, type WeeklyReviewStatus } from "@/lib/weekly-reviews";
import { listPromptPreviewAssets } from "@/lib/assets";
import { selectPromptPreview } from "@/lib/prompt-preview";
import "./home.css";

export const dynamic = "force-dynamic";

const kindLabels = { video: "视频", article: "文章", prompt: "提示词" };
const reviewStatusLabels: Record<WeeklyReviewStatus, string> = {
  verified: "已核验",
  partial: "部分核验",
  unverified: "未核验",
};

async function readPromptSummaries() {
  try {
    const library = await readPromptLibrary();
    const previewAssets = await listPromptPreviewAssets(library.prompts.map((prompt) => prompt.id));
    return {
      prompts: library.prompts.map((prompt) => {
        const preview = selectPromptPreview(prompt, previewAssets[prompt.id]);
        return {
          id: prompt.id,
          title: prompt.title,
          updatedAt: prompt.updatedAt,
          status: prompt.status,
          ...(preview ? { previewUrl: preview.url, previewIsPortrait: preview.isPortrait } : {}),
        };
      }),
      error: "",
    };
  } catch {
    return { prompts: [], error: "提示词资料暂时无法读取" };
  }
}

async function readArticleSummaries() {
  try {
    const articles = await listArticles();
    return {
      articles: articles.map((article) => ({
        id: article.id,
        title: article.title,
        updatedAt: article.updatedAt,
        status: article.status,
        ...resolveArticleHomePreview(article),
      })),
      error: "",
    };
  } catch {
    return { articles: [], error: "文章内容暂时无法读取" };
  }
}

async function readVideoSummaries() {
  try {
    const projects = await readVideoProjects();
    return {
      videos: projects.filter((project) => !project.archivedAt).map((project) => ({
        id: project.id,
        title: project.title,
        href: project.href,
        updatedAt: project.updatedAt,
        updatedLabel: project.updatedLabel,
        progress: project.progress,
        ...resolveVideoHomePreview(project),
      })),
      error: "",
    };
  } catch {
    return { videos: [], error: "视频项目暂时无法读取" };
  }
}

async function readLatestWeeklyReview() {
  try {
    const source = await readWeeklyReviews();
    return {
      review: source.reviews[0],
      error: source.invalidFiles.length ? `有 ${source.invalidFiles.length} 份回顾无法读取` : "",
    };
  } catch {
    return { review: undefined, error: "每周回顾暂时无法读取" };
  }
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(new Date(value));
}

function HomeCard({ item }: { item: HomeItem }) {
  return (
    <Link className="home-content-card" href={item.href}>
      <span className={`home-card-media${item.previewIsPortrait ? " home-card-media--portrait" : ""}`} data-kind={item.kind}>
        {item.previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local media is served through project-owned API routes.
          <img alt="" src={item.previewUrl} />
        ) : (
          <span className="home-card-placeholder" aria-hidden="true"><i>{kindLabels[item.kind]}</i><b>暂无封面</b></span>
        )}
      </span>
      <span className="home-card-copy">
        <strong>{item.title}</strong>
        <span className="home-card-foot">
          <small>{item.updatedLabel}</small>
          <span className="home-card-tags">
            <span className={`home-kind home-kind-${item.kind}`}>{kindLabels[item.kind]}</span>
            <span className="home-state-tag">{item.state}</span>
          </span>
        </span>
      </span>
    </Link>
  );
}

function ContinueList({ items }: { items: HomeItem[] }) {
  if (!items.length) return <p className="home-empty">没有待继续处理的内容。</p>;

  return (
    <div className="home-card-grid home-continue-cards">
      {items.map((item) => <HomeCard item={item} key={`${item.kind}-${item.id}`} />)}
    </div>
  );
}

function UpdateCards({ items }: { items: HomeItem[] }) {
  return (
    <div className="home-card-grid home-update-cards">
      {items.map((item) => <HomeCard item={item} key={`${item.kind}-${item.id}`} />)}
    </div>
  );
}

export default async function Home() {
  const [videoSource, promptSource, articleSource, weeklySource] = await Promise.all([readVideoSummaries(), readPromptSummaries(), readArticleSummaries(), readLatestWeeklyReview()]);
  const overview = buildHomeOverview({
    videos: videoSource.videos,
    prompts: promptSource.prompts,
    articles: articleSource.articles,
    jobs: [],
  });

  return (
    <main className="home-page">
      <header className="home-header">
        <div className="home-title-block">
          <p className="eyebrow">OVERVIEW / LOCAL WORKSPACE</p>
          <div className="home-title-row"><h1>创作总览</h1><p>从正在推进的项目，到可复用的创作资产。</p></div>
        </div>
        <details className="home-create-menu">
          <summary>
            <span>快速创建</span>
            <svg aria-hidden="true" fill="none" viewBox="0 0 16 16">
              <path d="m4 6 4 4 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
            </svg>
          </summary>
          <nav aria-label="新建内容">
            <Link href="/videos"><strong>新建视频</strong><small>进入视频项目列表</small></Link>
            <Link href="/wechat"><strong>新建文章</strong><small>进入文章内容列表</small></Link>
            <Link href="/prompts/new"><strong>新建提示词</strong><small>创建一条提示词资产</small></Link>
          </nav>
        </details>
      </header>

      <div className="home-dashboard">
        <div className="home-main-column">
          <section className="home-section home-continue" aria-labelledby="continue-heading">
            <div className="home-section-heading"><div><p className="eyebrow">CONTINUE CREATING</p><h2 id="continue-heading">继续创作</h2></div><span>{overview.continueItems.length} 项待续</span></div>
            <ContinueList items={overview.continueItems} />
            {videoSource.error ? <p className="home-warning">{videoSource.error}</p> : null}{promptSource.error ? <p className="home-warning">{promptSource.error}</p> : null}{articleSource.error ? <p className="home-warning">{articleSource.error}</p> : null}
          </section>

          <section className="home-section home-updates" aria-labelledby="updates-heading">
            <div className="home-section-heading"><div><p className="eyebrow">RECENT UPDATES</p><h2 id="updates-heading">最近更新</h2></div><span>最新完成与变更</span></div>
            {overview.updates.length ? <UpdateCards items={overview.updates} /> : <p className="home-empty">暂时没有其它更新。</p>}
            {!articleSource.articles.length ? <div className="home-publisher-empty"><span>文章</span><strong>文章尚无内容</strong><Link href="/wechat">前往内容列表 →</Link></div> : null}
          </section>
        </div>

        <aside className="home-side-column" aria-label="创作回顾与参考">
          <section className="home-section home-weekly-section" aria-labelledby="weekly-heading">
            <div className="home-section-heading"><div><p className="eyebrow">WEEKLY REVIEW</p><h2 id="weekly-heading">最近回顾</h2></div><Link href="/weekly-reviews">全部回顾 →</Link></div>
            {weeklySource.review ? (
              <Link className="home-weekly-review" href={`/weekly-reviews/${weeklySource.review.week}`}>
                <span className="home-weekly-week">{weeklySource.review.week}</span>
                <strong>{weeklySource.review.title}</strong>
                <small>{weeklySource.review.summary}</small>
                <span className="home-weekly-next">下周重点 · {weeklySource.review.nextAction}</span>
                <span className="home-weekly-meta" data-status={weeklySource.review.status}>{reviewStatusLabels[weeklySource.review.status]} · {displayDate(weeklySource.review.generatedAt)}</span>
              </Link>
            ) : (
              <div className="home-empty home-weekly-empty"><strong>暂无回顾</strong><span>Codex 自动任务生成后会显示在这里。</span><Link href="/weekly-reviews">查看回顾归档 →</Link></div>
            )}
            {weeklySource.error ? <p className="home-warning">{weeklySource.error}</p> : null}
          </section>

          <section className="home-section home-guide-section" aria-labelledby="guide-heading">
            <div className="home-section-heading"><div><p className="eyebrow">CREATIVE REFERENCE</p><h2 id="guide-heading">创作参考</h2></div></div>
            <a className="home-guide-link" href="/fashion-studio-guide/index.html" target="_blank" rel="noreferrer">
              <span className="home-guide-media" aria-hidden="true" />
              <span className="home-guide-copy">
                <strong>时尚棚拍现场手册</strong>
                <small>20 套穿搭 · 20 个动作 · 6 组道具</small>
                <span className="home-sr-only">（在新窗口打开）</span>
              </span>
              <svg aria-hidden="true" fill="none" viewBox="0 0 16 16">
                <path d="M6 3h7v7M13 3 5 11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4" />
                <path d="M11 9v4H3V5h4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4" />
              </svg>
            </a>
          </section>

          {overview.jobs.length ? <section className="home-section home-jobs-section" aria-labelledby="jobs-heading">
            <div className="home-section-heading"><div><p className="eyebrow">TASKS</p><h2 id="jobs-heading">进行中的任务</h2></div></div>
            <ul className="home-job-list">{overview.jobs.map((job) => <li key={job.id}><strong>{job.title}</strong><span>{job.state}</span></li>)}</ul>
          </section> : null}
        </aside>
      </div>
    </main>
  );
}
