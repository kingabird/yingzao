import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "动作详情 · 映造" };

export default function PoseDetailPage() {
  redirect("/poses");
}
