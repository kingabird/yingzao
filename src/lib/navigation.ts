export type NavigationItem = { label: string; href: string };

export const NAV_ITEMS: readonly NavigationItem[] = [
  { label: "首页", href: "/" },
  { label: "选题雷达", href: "/topic-radar" },
  { label: "视频", href: "/videos" },
  { label: "文章", href: "/wechat" },
  { label: "提示词", href: "/prompts" },
  { label: "数字资产", href: "/digital-assets" },
  { label: "动作", href: "/poses" },
  { label: "AI 工具", href: "/tools" },
  { label: "系统", href: "/system" },
];

export function isNavigationActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function isFocusRoute(pathname: string) {
  return /^\/videos\/[^/]+$/.test(pathname);
}
