"use client";
/* eslint-disable @next/next/no-img-element -- pose images are served by protected dynamic file routes. */

import DialogSurface from "@/app/components/dialog-surface";
import Link from "next/link";
import { useState } from "react";
import type { usePromptDetail } from "./use-prompt-detail";

const roleLabels = { original: "原始参考", neutral: "中性人体模型", openpose: "OpenPose 骨架", "contact-depth": "接触 / 深度图", fused: "融合参考", "reference-generated": "参考生成" } as const;

export default function PosePickerDialog({ controller }: { controller: ReturnType<typeof usePromptDetail>["dialogs"]["posePicker"] }) {
  const { poses, posePickerOpen, posePickerTriggerRef, selectedPoseVariant, setPosePickerOpen, selectPose } = controller;
  const [query, setQuery] = useState("");
  const available = poses.filter((pose) => pose.status === "active" && pose.variants.length && `${pose.name} ${pose.summary} ${pose.tags.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <DialogSurface className="pose-picker-surface" labelledBy="pose-picker-title" onRequestClose={() => setPosePickerOpen(false)} open={posePickerOpen} returnFocusRef={posePickerTriggerRef} size="wide">
    <section className="pose-picker-dialog">
      <header><div><p className="eyebrow">ACTION CONTROL</p><h2 id="pose-picker-title">选择动作参考</h2></div><button onClick={() => setPosePickerOpen(false)} type="button">关闭</button></header>
      <p>每条图片提示词只选择一个视觉版本。这里保存的是引用；动作图片仍由动作库统一维护。</p>
      <input aria-label="搜索动作" className="pose-picker-search" onChange={(event) => setQuery(event.target.value)} placeholder="搜索动作名称、简介或标签" type="search" value={query} />
      {available.length ? <div className="pose-picker-list">{available.map((pose) => <section key={pose.id}><header><div><h3>{pose.name}</h3><p>{pose.summary || "未填写动作说明"}</p></div><span>{pose.variants.length} 个版本</span></header><div>{[...pose.variants].sort((left, right) => Number(right.id === pose.primaryVariantId) - Number(left.id === pose.primaryVariantId)).map((variant) => <button aria-pressed={selectedPoseVariant?.id === variant.id} key={variant.id} onClick={() => selectPose(pose.id, variant.id)} type="button"><img alt={`${pose.name} · ${variant.label}`} src={`/api/pose-assets/${pose.id}/variants/${variant.id}/file`} /><span><strong>{variant.label}{variant.id === pose.primaryVariantId ? " · 主要参考" : ""}</strong><small>{roleLabels[variant.role]}</small></span></button>)}</div></section>)}</div> : <div className="pose-picker-empty"><strong>{query ? "没有符合搜索的动作" : "暂无可用动作"}</strong><p>{query ? "调整关键词后再试。" : "请先在动作库创建动作并上传至少一个视觉版本。"}</p>{query ? null : <Link href="/poses">前往动作库</Link>}</div>}
    </section>
  </DialogSurface>;
}
