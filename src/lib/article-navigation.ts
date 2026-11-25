type ArticleListLocation = {
  pathname: string;
  search: string;
  hash: string;
};

export function articleDeepLink(articleId: string) {
  return `/wechat?article=${encodeURIComponent(articleId)}`;
}

export function selectedArticleId(search: string) {
  return new URLSearchParams(search).get("article")?.trim() || "";
}

export function resolveArticleSelection<T extends { id: string }>(search: string, articles: readonly T[]) {
  const articleId = selectedArticleId(search);
  if (!articleId) return { state: "none" } as const;
  const article = articles.find((item) => item.id === articleId);
  return article
    ? { state: "found", article } as const
    : { state: "missing", articleId } as const;
}

export function articleListUrl(location: ArticleListLocation) {
  const search = new URLSearchParams(location.search);
  search.delete("article");
  const suffix = search.toString();
  return `${location.pathname}${suffix ? `?${suffix}` : ""}${location.hash}`;
}
