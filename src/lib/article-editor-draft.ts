import type { Article, ArticleInput, ArticleType } from "./articles";

export const DEFAULT_ARTICLE_HASHTAGS = [
  "#AI创作 #AI摄影",
  "#时尚摄影 #人像摄影 #高跟鞋穿搭 #通勤穿搭 #OOTD",
].join("\n");

export const DEFAULT_CAROUSEL_WRITING_PROMPT = `请完整观察这组按当前顺序排列的图片，以 AI 视觉创作者分享作品的身份，为指定平台撰写图文文案。

图片是内容主体，文字负责点出创作看点和具体的视觉关系，不写成长篇图片赏析，也不默认写成亲历者的生活或穿搭记录。

【发布设置】
- 平台：[小红书 / 微信公众号 / 其他；未填写时默认小红书]
- 内容类型：[AI 视觉作品 / 穿搭灵感 / 创作分享 / 工具介绍 / 教程]
- 希望突出的主题或视觉看点：[可留空，根据图片提炼]
- 必须保留的信息：[可留空]
- 已确认的参考来源与制作记录：[工具、模型、提示词、制作步骤等；没有则留空]

【身份与事实边界】
- 默认身份是 AI 视觉创作者，这组图片按作者的 AI 创作作品介绍；作者明确说明其他来源时，以真实来源为准。
- 分享作品、视觉想法与审美选择，不冒充画中人物或真实穿搭体验者。角色口吻仅在作者明确要求时使用。
- 区分画面观察与真实创作过程：可以描述“这组以酒红色为视觉重点”；未经作者提供，不写使用了某模型、反复调整次数、具体参数或制作步骤。
- 不虚构购买、穿着、实地拍摄、个人经历或长期偏好，不编造人物心理和故事。
- 不识别、不猜测人物的真实身份；不虚构品牌、地点、价格、真实材质、舒适度、数据或工具功能。
- 只能使用图片可确认的视觉信息或作者提供的事实。可见的光泽、纹理不等于真实材质；从画面推测的创作意图应作为解读，不写成已确认的制作经历。

【写作方法】
- 先观察完整组图及顺序，再选择一两个具体看点：主题、配色、构图、光影、线条或材质表现，不必面面俱到。
- 围绕看点选取两三个画面细节展开，不逐张罗列“第一张、第二张”，不机械描述所有图片。
- 开头直接进入作品或视觉重点。语气像创作者自然分享，中文、口语、克制、具体。
- 不把每篇都写成技术教程，也不必每段重复强调 AI。
- 少用“高级感、氛围感、拿捏、瞬间提升”等抽象评价，避免营销腔、套路金句、空泛赞美和强行互动。
- 结尾可以停在具体细节上，不必总结或升华。表情符号按语气需要使用，不强制添加。
- 来源信息单独整理，除非特别要求，不把完整网址写进轮播说明。

【篇幅与平台】
- 小红书视觉作品正文默认约 40–120 字，简单组图可以更短，不设最低字数，不凑字数；适当分段。
- 工具介绍、教程或其他平台按内容需要调整篇幅，但必须有已确认的资料支撑。
- 标题简短、具体，每个只突出一个看点，不夸张、不制造悬念。
- 小红书默认不另写摘要；其他平台按需提供。

【标签】
- 选择 4–7 个与作品实际相关的标签，AI 作品保留 #AI创作，可按内容补充 #AI影像、#AI摄影 等。
- 从创作类型、主体、视觉风格或用途选择，不凑数量，不添加无关热门标签。

【输出格式】
推荐标题：

正文（轮播说明）：

标签：

标题备选：
1.
2.

封面建议：指出图片序号，并简述理由。

将备选标题与封面建议放在发布文案之后，不把分析过程或内部规则混入正文。`;

export function createArticleEditorDraft(article: Article | null, initialType: ArticleType): ArticleInput & { writingPrompt: string } {
  if (article) {
    return {
      type: article.type,
      title: article.title,
      summary: article.summary,
      sourceUrl: article.sourceUrl,
      body: article.body,
      caption: article.caption,
      writingPrompt: article.writingPrompt,
      status: article.status,
    };
  }

  return {
    type: initialType,
    title: "",
    summary: "",
    sourceUrl: "",
    body: initialType === "article" ? DEFAULT_ARTICLE_HASHTAGS : "",
    caption: initialType === "carousel" ? DEFAULT_ARTICLE_HASHTAGS : "",
    writingPrompt: initialType === "carousel" ? DEFAULT_CAROUSEL_WRITING_PROMPT : "",
    status: "draft",
  };
}
