import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("prompt detail entry only composes the controller and presentation boundaries", async () => {
  const source = await readFile("src/app/prompts/prompt-detail-client.tsx", "utf8");

  for (const component of ["PromptDetailHeader", "PromptPreviewPanel", "PromptEditorPanel", "PromptDetailDialogs"]) {
    assert.ok(source.includes(`<${component}`));
  }
  assert.doesNotMatch(source, /fetch\(/);
});

test("prompt article association reuses the existing article reader dialog", async () => {
  const [editor, dialogs, picker, videoPicker, associationCard, associationStyles] = await Promise.all([
    readFile("src/app/prompts/prompt-editor-panel.tsx", "utf8"),
    readFile("src/app/prompts/prompt-detail-dialogs.tsx", "utf8"),
    readFile("src/app/prompts/article-picker-dialog.tsx", "utf8"),
    readFile("src/app/videos/video-project-association-dialogs.tsx", "utf8"),
    readFile("src/app/components/association-option-card.tsx", "utf8"),
    readFile("src/app/components/association-option-card.module.css", "utf8"),
  ]);

  assert.match(editor, /关联已完成文章/);
  assert.match(editor, /<div className="prompt-context-cards">[\s\S]*prompt-pose-control[\s\S]*prompt-article-control[\s\S]*<\/div>/);
  assert.match(editor, /setArticleReaderOpen\(true\)/);
  assert.match(dialogs, /import ArticleReaderDialog from "@\/app\/wechat\/article-reader-dialog"/);
  assert.match(dialogs, /<ArticleReaderDialog/);
  assert.match(picker, /article\.status === "completed"/);
  assert.match(picker, /<DialogSurface/);
  assert.match(picker, /<AssociationOptionGrid[^>]*ariaLabel="文章选择"/);
  assert.match(picker, /<AssociationOptionCard[\s\S]*imageUrl=\{article\.images\[0\] \? articleImageUrl\(article\.id, article\.images\[0\]\.id\) : undefined\}/);
  assert.match(videoPicker, /<AssociationOptionGrid[^>]*ariaLabel="提示词选择"/);
  assert.match(videoPicker, /<AssociationOptionCard/);
  assert.match(associationCard, /role="radio"/);
  assert.match(associationStyles, /\.grid\{[^}]*grid-template-columns:repeat\(auto-fill,minmax\(150px,1fr\)\)/);
  assert.match(associationStyles, /\.card\{[^}]*grid-template-rows:/);
  assert.match(associationStyles, /\.description\{[^}]*-webkit-line-clamp:3/);

  const styles = await readFile("src/app/prompts/prompts.css", "utf8");
  assert.match(styles, /\.prompt-context-cards \{ display: grid; grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(styles, /@media \(max-width: 720px\) \{ \.prompt-context-cards \{ grid-template-columns: 1fr; \}/);
});

test("prompt controllers keep network transport in the API modules", async () => {
  const sources = await Promise.all(["use-prompt-detail", "use-prompt-draft", "use-prompt-media", "use-prompt-associations"].map(name => readFile(`src/app/prompts/${name}.ts`, "utf8")));
  for (const source of sources) assert.doesNotMatch(source, /\bfetch\s*\(/);
});

test("preview menu keeps keyboard navigation and explicit digital-asset save", async () => {
  const source = await readFile("src/app/prompts/prompt-preview-panel.tsx", "utf8");

  assert.match(source, /aria-haspopup="menu"/);
  assert.match(source, /event\.key === "ArrowDown"/);
  assert.match(source, /event\.key === "Home"/);
  assert.match(source, /<SaveAsDigitalAssetDialog/);
  assert.match(source, /type: "prompt-result"/);
});

test("prompt library keeps top filter names accessible without visible headings", async () => {
  const source = await readFile("src/app/prompts/prompts-client.tsx", "utf8");

  assert.match(source, /<input aria-label="搜索提示词"/);
  assert.doesNotMatch(source, /<span>搜索提示词<\/span>/);
  assert.match(source, /aria-label=\{showLabel \? undefined : label\}/);
  assert.equal(source.match(/showLabel=\{false\}/g)?.length, 3);
});

test("prompt cards lift subtly on hover and respect reduced motion", async () => {
  const styles = await readFile("src/app/prompts/prompts.css", "utf8");

  assert.match(styles, /\.prompt-card:hover \{ transform: translateY\(-2px\);/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.prompt-card:hover \{ transform: none; \}/);
});
