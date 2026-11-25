import type { Metadata } from "next";
import ArticlesClient from "./articles-client";

export const metadata: Metadata = { title: "文章 · 映造" };
export default function WechatPage() { return <ArticlesClient />; }
