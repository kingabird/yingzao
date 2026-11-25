import type { Metadata } from "next";
import CaptureInboxClient from "./capture-inbox-client";

export const metadata: Metadata = { title: "提示词采集箱 · 映造" };

export default function PromptInboxPage() {
  return <CaptureInboxClient />;
}
