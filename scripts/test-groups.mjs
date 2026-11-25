const isDomTest = (file) => /\.dom\.test\.tsx?$/.test(file);
const groupMatchers = {
  unit: (file) => !isDomTest(file),
  articles: (file) => /^(?:articles?|wechat-)/.test(file)
    || file === "prompt-article-link-api.test.ts"
    || file === "xiaohongshu-publisher.test.ts",
  "video-projects": (file) => /^video-/.test(file),
  videos: (file) => /^videos?[-.]/.test(file),
  dom: isDomTest,
  "source-contracts": (file) => file.endsWith(".source.test.ts"),
};

export function selectTestFiles(files, group) {
  const matches = groupMatchers[group];
  if (!matches) throw new Error(`未知测试分组：${group}`);
  return files.filter((file) => /\.test\.tsx?$/.test(file) && matches(file)).sort();
}
