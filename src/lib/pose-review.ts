import type { PoseVariant } from "./pose-assets";

export const POSE_REVIEW_STATUSES = ["unreviewed", "selected", "needs-work"] as const;
export type PoseReviewStatus = typeof POSE_REVIEW_STATUSES[number];
export type PoseReviewInput = { status: PoseReviewStatus; note: string };
export type PoseVariantReview = PoseReviewInput & { updatedAt: string };
export const POSE_REVIEW_NOTE_LIMIT = 2000;
export const poseReviewLabels: Record<PoseReviewStatus, string> = { unreviewed: "未标记", selected: "入选", "needs-work": "待修" };

export function readPoseReview(variant?: PoseVariant): PoseReviewInput {
  return { status: variant?.review?.status ?? "unreviewed", note: variant?.review?.note ?? "" };
}

export function samePoseReview(a: PoseReviewInput, b: PoseReviewInput) {
  return a.status === b.status && a.note === b.note;
}

export function posePromptDraftHref(poseId: string, variantId: string) {
  return `/prompts/new?${new URLSearchParams({ pose: poseId, variant: variantId })}`;
}
