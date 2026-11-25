import type { Metadata } from "next";
import CombinationsClient from "./combinations-client";
export const metadata: Metadata = { title: "提示词组合 · 映造" };
export default function Page() { return <CombinationsClient />; }
