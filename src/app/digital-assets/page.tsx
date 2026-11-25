import type { Metadata } from "next";
import { listDigitalAssets } from "@/lib/digital-assets";
import { filtersFromSearchParams } from "@/lib/digital-asset-view";
import DigitalAssetsClient from "./digital-assets-client";
import "./digital-assets.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "数字资产 · 映造" };

export default async function DigitalAssetsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [assets, resolvedSearchParams] = await Promise.all([listDigitalAssets(), searchParams]);
  return <DigitalAssetsClient initialAssets={assets} initialFilters={filtersFromSearchParams(resolvedSearchParams)} />;
}
