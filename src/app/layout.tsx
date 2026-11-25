import type { Metadata } from "next";
import AppFrame from "./components/app-frame";
import { LocalFeaturesProvider } from "./components/local-features";
import { authenticationRequired, localFeaturesEnabled } from "@/lib/deployment";
import "./globals.css";
import "./wechat/wechat.css";
import "./wechat/article-editor.css";

export const metadata: Metadata = {
  title: "映造 · AI 内容创作工作台",
  description: "管理视频、文章、提示词与 AI 工具的本地内容创作工作台",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body><LocalFeaturesProvider enabled={localFeaturesEnabled()}><AppFrame authenticationRequired={authenticationRequired()}>{children}</AppFrame></LocalFeaturesProvider></body>
    </html>
  );
}
