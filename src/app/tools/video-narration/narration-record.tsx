"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { NarrationJob } from "@/lib/video-narration";
import styles from "./workspace.module.css";

const labels = { queued: "等待启动", running: "生成中", succeeded: "已完成", failed: "失败" };
let currentAudio: HTMLAudioElement | null = null;

function clockTime(value: number) {
  const seconds = Math.floor(Number.isFinite(value) ? Math.max(0, value) : 0);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function DownloadIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>;
}

export function NarrationPlayer({ src, duration: initialDuration = 0 }: { src: string; duration?: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [duration, setDuration] = useState(initialDuration);
  const [time, setTime] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const player = audio.current;
    return () => {
      if (player && !player.paused) player.pause();
      if (currentAudio === player) currentAudio = null;
    };
  }, []);

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) { player.pause(); return; }
    if (currentAudio && currentAudio !== player) currentAudio.pause();
    currentAudio = player;
    setError(""); setLoading(true);
    try { await player.play(); }
    catch { if (currentAudio === player) setError("暂时无法播放，可下载音轨试听。"); setPlaying(false); }
    finally { setLoading(false); }
  }

  return <>
    <div className={styles.player}>
      <audio ref={audio} src={src} preload="metadata" hidden onLoadedMetadata={(event) => {
        const value = event.currentTarget.duration;
        if (Number.isFinite(value) && value > 0) { setDuration(value); setReady(true); }
      }} onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setTime(0); }} onWaiting={() => setLoading(true)} onPlaying={() => setLoading(false)} onCanPlay={() => setLoading(false)} onError={() => { setError("音轨加载失败，请下载后试听。"); setLoading(false); setPlaying(false); }} />
      <div className={styles.timeline}>
        <input type="range" min="0" max={duration || 1} step="0.1" value={Math.min(time, duration || 1)} disabled={!ready} aria-label="配音播放进度" aria-valuetext={`${clockTime(time)} / ${clockTime(duration)}`} style={{ "--audio-progress": `${duration ? Math.min(100, time / duration * 100) : 0}%` } as CSSProperties} onChange={(event) => {
          if (audio.current) { audio.current.currentTime = Number(event.target.value); setTime(Number(event.target.value)); }
        }} />
        <span className={styles.time}>{clockTime(time)}<span> / {clockTime(duration)}</span></span>
      </div>
      <button type="button" className={styles.playButton} aria-label={playing ? "暂停配音" : "播放配音"} aria-busy={loading} disabled={loading && !playing} onClick={toggle}>
        {loading ? <span className={styles.loadingMark}>···</span> : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{playing ? <path d="M6 4h4v16H6zm8 0h4v16h-4z" /> : <path d="m8 4 13 8-13 8z" />}</svg>}
      </button>
      <a className={styles.iconLink} href={`${src}&download=1`} aria-label="下载总音轨" title="下载总音轨"><DownloadIcon /></a>
    </div>
    {error && <p className={styles.playbackError} role="alert">{error}</p>}
  </>;
}

function fileLabel(file: string) {
  const scene = /^scenes\/scene-(\d+)\.wav$/.exec(file);
  if (scene) return `镜头 ${Number(scene[1])} 音轨`;
  if (file === "timeline.json") return "时间轴";
  if (file.endsWith("manifest.json")) return "生成清单";
  return file;
}

export default function NarrationRecord({ job, onDelete }: { job: NarrationJob; onDelete: (job: NarrationJob, trigger: HTMLButtonElement) => void }) {
  const audio = job.mode === "full_track" ? "full-track.wav" : "master.wav";
  const files = job.files.filter((file) => file !== audio);
  const fileUrl = (name: string) => `/api/tools/video-narration/${job.id}/file?name=${encodeURIComponent(name)}`;
  return <article className={styles.job}>
    <div className={styles.jobHeading}>
      <h3>{job.mode === "full_track" ? "全文配音" : "分镜配音"}{job.model === "base" ? <span>音色克隆</span> : job.speaker && <span>{job.speaker}</span>}</h3>
      <div className={styles.recordActions}>
        <span className={styles.jobStatus} role="status" data-state={job.status}>{labels[job.status]}</span>
        <button type="button" className={styles.deleteButton} aria-label="删除配音记录" title={job.status === "queued" || job.status === "running" ? "生成中的任务暂不能删除" : "删除配音记录及文件"} disabled={job.status === "queued" || job.status === "running"} onClick={(event) => onDelete(job, event.currentTarget)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg></button>
      </div>
    </div>
    <p className={styles.jobMeta}><time dateTime={job.createdAt} title={new Date(job.createdAt).toLocaleString("zh-CN")}>{new Date(job.createdAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}</time><span>{job.model === "base" ? job.referenceName || "Base 音色克隆" : job.profile}</span></p>
    {job.instruction && <p className={styles.jobTone} title={job.instruction}>{job.instruction}</p>}
    {job.error && <p role="alert" className={styles.error}>{job.error}</p>}
    {job.status === "succeeded" && <>
      <NarrationPlayer src={fileUrl(audio)} duration={job.duration} />
      {files.length > 0 && <details className={styles.fileDetails}>
        <summary><span>分镜与文件 <span className={styles.fileCount}>{files.length}</span></span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
        <div className={styles.downloads}>{files.map((file) => <a key={file} title={file} href={`${fileUrl(file)}&download=1`}><DownloadIcon />{fileLabel(file)}</a>)}</div>
      </details>}
    </>}
  </article>;
}
