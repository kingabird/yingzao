import type { Metadata } from "next";
import Link from "next/link";
import { PosePromptDraftError, resolvePosePromptSeed } from "@/lib/pose-prompt-draft";
import PromptDetailClient from "../prompt-detail-client";

export const metadata: Metadata = { title: "新建提示词 · 映造" };

export default async function NewPromptPage({ searchParams }: { searchParams: Promise<{ capture?: string; template?: string; combination?: string; combinationDraft?: string; pose?: string; variant?: string }> }) {
  const { capture, template, combination, combinationDraft, pose, variant } = await searchParams;
  if (pose !== undefined || variant !== undefined) {
    let seed;
    try {
      if (capture || combination || combinationDraft) throw new PosePromptDraftError("无法同时载入多个草稿来源，请从动作库重新创建");
      seed = await resolvePosePromptSeed(pose, variant);
    } catch (error) {
      if (!(error instanceof PosePromptDraftError)) throw error;
      return <main className="prompts-page"><h1>无法带入所选动作</h1><p role="alert">{error.message}</p><Link href="/poses">返回动作库</Link></main>;
    }
    return <PromptDetailClient key={`${seed.poseReference.poseId}/${seed.poseReference.variantId}`} poseSeed={seed} />;
  }
  return <PromptDetailClient captureId={capture} combinationId={!capture ? combination : undefined} combinationDraftId={!capture && !combination ? combinationDraft : undefined} startWithTemplate={!capture && !combinationDraft && !combination && template === "1"} />;
}
