import type { Metadata } from "next";
import PromptsClient from "./prompts-client";

export const metadata: Metadata = { title: "提示词资料室 · 映造" };

export default function PromptsPage() { return <PromptsClient />; }
