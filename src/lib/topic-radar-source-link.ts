// Preserve source records; older unsigned Xiaohongshu URLs are not usable direct links.
export function radarSourceLink(url: string, title: string) {
  const parsed = new URL(url);
  const xhsNote = parsed.hostname === "www.xiaohongshu.com" && /^\/(?:explore|search_result)\/[a-f0-9]{24}\/?$/i.test(parsed.pathname);
  if (!xhsNote || parsed.searchParams.get("xsec_token")?.trim()) return { href: url, searchFallback: false };
  const search = new URL("https://www.xiaohongshu.com/search_result/");
  search.searchParams.set("keyword", title);
  search.searchParams.set("source", "web_search_result_notes");
  search.searchParams.set("type", "51");
  return { href: search.href, searchFallback: true };
}
