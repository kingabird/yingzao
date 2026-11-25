import type { Metadata } from "next";
import PromptDetailClient from "../prompt-detail-client";

export const metadata: Metadata = { title: "提示词详情 · 映造" };

export default async function PromptDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PromptDetailClient promptId={id} />;
}
