"use client";

import { useEffect, useRef, useState } from "react";

export type VideoStageNavigationItem = {
  id: string;
  index: string;
  title: string;
  meta: string;
  state: "complete" | "current" | "pending";
};

const labels = { complete: "已保存", current: "进行中", pending: "待补充" } as const;

function initialActiveStageId(stages: VideoStageNavigationItem[], fallback: string) {
  if (typeof window !== "undefined") {
    const id = window.location.hash.replace(/^#stage-/, "");
    if (stages.some((stage) => stage.id === id)) return id;
  }
  return stages[0]?.id || fallback;
}

export default function VideoStageNavigation({ currentStageId, stages }: { currentStageId: string; stages: VideoStageNavigationItem[] }) {
  const [activeStageId, setActiveStageId] = useState(() => initialActiveStageId(stages, currentStageId));
  const stageIntentRef = useRef<string | null>(null);

  useEffect(() => {
    const ids = stages.map((stage) => stage.id);
    const readingLine = 24;
    const syncActiveStage = () => {
      const intendedId = stageIntentRef.current;
      if (intendedId) {
        const intendedSection = document.getElementById(`stage-${intendedId}`);
        const atDocumentEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
        if (!intendedSection || intendedSection.getBoundingClientRect().top <= readingLine || atDocumentEnd) stageIntentRef.current = null;
        else return;
      }
      const stageAtReadingLine = stages.reduce<string | null>((activeId, stage) => {
        const section = document.getElementById(`stage-${stage.id}`);
        return section && section.getBoundingClientRect().top <= readingLine ? stage.id : activeId;
      }, null);
      setActiveStageId(stageAtReadingLine || stages[0]?.id || currentStageId);
    };
    const fromHash = () => {
      const id = window.location.hash.replace(/^#stage-/, "");
      if (ids.includes(id)) { stageIntentRef.current = id; setActiveStageId(id); return; }
      stageIntentRef.current = null;
      setActiveStageId(stages[0]?.id || currentStageId);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("scroll", syncActiveStage, { passive: true });
    window.addEventListener("resize", syncActiveStage);
    syncActiveStage();
    return () => { window.removeEventListener("hashchange", fromHash); window.removeEventListener("scroll", syncActiveStage); window.removeEventListener("resize", syncActiveStage); };
  }, [currentStageId, stages]);

  return <nav aria-label="视频项目流程" className="video-stage-navigation">
    <div className="video-stage-navigation-heading"><div><p className="eyebrow">PROJECT FLOW</p><strong>视频流程</strong></div><span>横向查看 4 步</span></div>
    <ol>{stages.map((stage) => <li key={stage.id}><a aria-current={activeStageId === stage.id ? "step" : undefined} data-active={activeStageId === stage.id || undefined} data-state={stage.state} href={`#stage-${stage.id}`} onClick={() => { stageIntentRef.current = stage.id; setActiveStageId(stage.id); }}><span className="video-stage-index">{stage.index}</span><span className="video-stage-nav-copy"><strong>{stage.title}</strong><small>{stage.meta}</small></span><span className="video-stage-state">{labels[stage.state]}</span></a></li>)}</ol>
  </nav>;
}
