export type VideoProject = {
  id: string;
  title: string;
  category: string;
  duration: string;
  aspectRatio: string;
  progress: number;
  updatedAt: string;
  updatedLabel: string;
  nextStep: string;
  color: "sky" | "ink" | "dawn";
};

export const VIDEO_PROJECTS: readonly VideoProject[] = [
  {
    id: "why-sky-is-blue",
    title: "为什么天空是蓝色",
    category: "科学短片",
    duration: "01:17",
    aspectRatio: "16 : 9",
    progress: 78,
    updatedAt: "2026-07-31T14:20:00+08:00",
    updatedLabel: "今天 14:20",
    nextStep: "确认镜头 03",
    color: "sky",
  },
  {
    id: "song-landscape-day",
    title: "宋代山水的一天",
    category: "人文视频",
    duration: "02:40",
    aspectRatio: "16 : 9",
    progress: 36,
    updatedAt: "2026-07-30T18:40:00+08:00",
    updatedLabel: "昨天 18:40",
    nextStep: "补充分镜文案",
    color: "ink",
  },
  {
    id: "city-migratory-birds",
    title: "城市里的候鸟",
    category: "观察纪录",
    duration: "00:58",
    aspectRatio: "9 : 16",
    progress: 12,
    updatedAt: "2026-07-29T12:00:00+08:00",
    updatedLabel: "7 月 29 日",
    nextStep: "整理旁白参考",
    color: "dawn",
  },
];

export function getVideoProject(id: string): VideoProject | undefined {
  return VIDEO_PROJECTS.find((video) => video.id === id);
}
