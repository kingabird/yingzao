import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDigitalAssetBySlug, listDigitalAssets } from "@/lib/digital-assets";
import { readPromptLibrary } from "@/lib/prompts";
import { listPoseAssets } from "@/lib/pose-assets";
import { readVideoProjects } from "@/lib/video-projects";
import DigitalAssetDetailClient from "./digital-asset-detail-client";
import "../digital-assets.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "资产详情 · 映造" };

export default async function DigitalAssetDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const asset = await getDigitalAssetBySlug((await params).slug);
  if (!asset) notFound();
  const [videoProjects, promptLibrary, poses, assets] = await Promise.all([readVideoProjects(), readPromptLibrary(), listPoseAssets(), listDigitalAssets()]);
  const outfits = assets.filter((item) => item.kind === "outfit" && item.status === "active");
  return (
    <main className="asset-detail-page">
      <nav aria-label="面包屑" className="asset-breadcrumb"><Link href="/">映造</Link><span>/</span><Link href="/digital-assets">数字资产</Link><span>/</span><strong>{asset.name}</strong></nav>
      <DigitalAssetDetailClient
        initialAsset={asset}
        outfits={outfits}
        poses={poses}
        projects={[]}
        videoProjects={videoProjects.map((project) => ({ id: project.id, title: project.title, href: project.href }))}
        prompts={promptLibrary.prompts.filter((prompt) => prompt.id && prompt.title).map((prompt) => ({ id: prompt.id, title: prompt.title, href: `/prompts/${prompt.id}` }))}
      />
    </main>
  );
}
