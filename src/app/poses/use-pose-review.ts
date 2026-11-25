"use client";

import { useState } from "react";
import { ApiClientError, requestJson } from "@/lib/api-client";
import type { PoseAsset } from "@/lib/pose-assets";
import { readPoseReview, samePoseReview, type PoseReviewInput } from "@/lib/pose-review";

type ReviewDraft = PoseReviewInput & { base: PoseReviewInput; revision: number; conflict?: boolean };
type Feedback = { variantId: string; message: string; error: boolean; stale?: boolean };

export function usePoseReview(initialPose: PoseAsset, onSaved?: (pose: PoseAsset) => void) {
  const [pose, setPose] = useState(initialPose);
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  function changeReview(variantId: string, changes: Partial<PoseReviewInput>) {
    setDrafts((current) => {
      const base = readPoseReview(pose.variants.find((variant) => variant.id === variantId));
      const draft = { ...(current[variantId] ?? { ...base, base, revision: pose.revision }), ...changes };
      const next = { ...current };
      if (samePoseReview(draft, base)) delete next[variantId];
      else next[variantId] = draft;
      return next;
    });
    setFeedback(null);
  }

  function acceptPose(next: PoseAsset) {
    setPose(next);
    onSaved?.(next);
  }

  async function saveReview(variantId: string, overwrite = false) {
    const draft = drafts[variantId];
    if (!draft || pending || (draft.conflict && !overwrite)) return;
    const expectedRevision = overwrite ? pose.revision : draft.revision;
    setPending(true);
    setFeedback(null);
    try {
      const next = await requestJson<PoseAsset>(`/api/pose-assets/${encodeURIComponent(pose.id)}/variants/${encodeURIComponent(variantId)}`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: draft.status, note: draft.note, expectedRevision }),
      }, { fallbackMessage: "无法保存审片记录" });
      acceptPose(next);
      setDrafts((current) => {
        const remaining = { ...current };
        delete remaining[variantId];
        // This write held the repository lock. Other drafts based on the same revision remain valid.
        for (const [id, value] of Object.entries(remaining)) {
          if (value.revision === expectedRevision) remaining[id] = { ...value, revision: next.revision };
        }
        return remaining;
      });
      setFeedback({ variantId, message: "审片记录已保存", error: false });
    } catch (error) {
      const stale = error instanceof ApiClientError && error.status === 409;
      setFeedback({ variantId, stale, error: true, message: stale ? "这条动作已有更新，草稿已保留。请载入最新记录后核对。" : error instanceof Error ? error.message : "无法保存审片记录" });
    } finally {
      setPending(false);
    }
  }

  async function reloadPose(variantId: string) {
    if (pending) return;
    setPending(true);
    try {
      const next = await requestJson<PoseAsset>(`/api/pose-assets/${encodeURIComponent(pose.id)}`, { cache: "no-store" }, { fallbackMessage: "无法载入最新记录" });
      acceptPose(next);
      setDrafts((current) => Object.fromEntries(Object.entries(current).map(([id, draft]) => {
        const latest = next.variants.find((variant) => variant.id === id);
        const conflict = !latest || !samePoseReview(draft.base, readPoseReview(latest));
        return [id, { ...draft, conflict, revision: conflict ? draft.revision : next.revision }];
      })));
      setFeedback({ variantId, message: "已载入最新记录，未保存的草稿已保留", error: false });
    } catch (error) {
      setFeedback({ variantId, message: error instanceof Error ? error.message : "无法载入最新记录", error: true, stale: true });
    } finally {
      setPending(false);
    }
  }

  function discardDraft(variantId: string) {
    setDrafts((current) => { const next = { ...current }; delete next[variantId]; return next; });
    setFeedback(null);
  }

  return { pose, drafts, pending, feedback, changeReview, saveReview, reloadPose, discardDraft, dirty: Object.keys(drafts).length > 0 };
}
