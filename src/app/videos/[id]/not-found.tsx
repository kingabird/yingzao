import Link from "next/link";
import "../videos.css";

export default function VideoNotFound() {
  return (
    <main className="video-not-found">
      <p className="eyebrow">VIDEO NOT FOUND</p>
      <h1>没有找到这个视频项目</h1>
      <p>项目可能已被移除，或当前链接不完整。你可以返回项目列表继续选择。</p>
      <div className="video-not-found-actions">
        <Link className="video-not-found-primary" href="/videos">返回视频列表</Link>
        <Link href="/">返回映造首页</Link>
      </div>
    </main>
  );
}
