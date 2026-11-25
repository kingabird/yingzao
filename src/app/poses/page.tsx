import type { Metadata } from "next";
import { listPoseAssets } from "@/lib/pose-assets";
import PosesClient from "./poses-client";
import "./poses.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "动作 · 映造" };

export default async function PosesPage() {
  return <PosesClient initialPoses={await listPoseAssets()} />;
}
