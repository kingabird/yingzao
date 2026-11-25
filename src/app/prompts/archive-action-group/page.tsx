import type { Metadata } from "next";
import ArchiveActionGroupClient from "../archive-action-group-client";

export const metadata: Metadata = { title: "归档动作组 · 映造" };

export default function ArchiveActionGroupPage() {
  return <ArchiveActionGroupClient />;
}
