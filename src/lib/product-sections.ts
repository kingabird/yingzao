export type ProductSection = {
  id: string;
  title: string;
  description: string;
  state: "available" | "planned" | "not-connected";
  href?: string;
};

export const WECHAT_SECTIONS: ProductSection[] = [
  { id: "topics", title: "选题", description: "整理文章方向与选题素材。", state: "planned" },
  { id: "drafts", title: "文章草稿", description: "在这里编辑和管理文章草稿。", state: "planned" },
  { id: "completed", title: "已完成", description: "查看已经完成的文章内容。", state: "planned" },
];

export const AI_TOOLS: ProductSection[] = [
  { id: "text-to-speech", title: "文字转语音", description: "使用 Qwen 生成全文或分镜配音，试听并下载音轨。", state: "available", href: "/tools/video-narration" },
  { id: "speech-recognition", title: "语音识别", description: "从音频中提取可编辑文字。", state: "not-connected" },
  { id: "image-generation", title: "图片生成", description: "为创作过程生成视觉素材。", state: "not-connected" },
  { id: "video-generation", title: "视频生成", description: "为视频创作准备生成入口。", state: "not-connected" },
  { id: "subtitles", title: "字幕制作", description: "制作并校对视频字幕。", state: "not-connected" },
];

export const SYSTEM_SECTIONS: ProductSection[] = [
  { id: "task-queue", title: "任务队列", description: "汇总需要处理的后台任务。", state: "planned" },
  { id: "local-services", title: "本地服务", description: "查看经过显式检查的本地服务状态。", state: "planned" },
  { id: "settings", title: "基础设置", description: "管理工作区的基础配置。", state: "planned" },
  { id: "weekly-reviews", title: "每周回顾", description: "查看 Codex 自动任务生成的周度记录。", state: "available", href: "/weekly-reviews" },
];
