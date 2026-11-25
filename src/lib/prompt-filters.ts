import type { Prompt, PromptMediaType, PromptStatus } from "./prompts";

export type PromptFilters = {
  query: string;
  category: "全部" | string;
  tag: "全部" | string;
  status: "全部" | PromptStatus;
  mediaType: "全部" | PromptMediaType;
  favorite: "全部" | "已收藏";
};

export function filterPrompts<T extends Pick<Prompt, "title" | "category" | "tags" | "positive" | "positiveZh" | "status" | "mediaType" | "isFavorite">>(prompts: T[], filters: PromptFilters) {
  const query = filters.query.trim().toLocaleLowerCase("zh-CN");

  return prompts.filter((prompt) => {
    const searchableText = [prompt.title, prompt.category, prompt.tags.join(" "), prompt.positive ?? "", prompt.positiveZh ?? ""]
      .join(" ")
      .toLocaleLowerCase("zh-CN");

    return (!query || searchableText.includes(query))
      && (filters.category === "全部" || prompt.category === filters.category)
      && (filters.tag === "全部" || prompt.tags.includes(filters.tag))
      && (filters.status === "全部" || prompt.status === filters.status)
      && (filters.mediaType === "全部" || prompt.mediaType === filters.mediaType)
      && (filters.favorite === "全部" || prompt.isFavorite);
  });
}
