import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("wechat list uses the shared full-width four-column layout and places platform actions over each card cover", async () => {
  const [client, menu, editor, picker, list, library, publication, douyinPublication, feedback, css, globalStyles] = await Promise.all([
    readFile("src/app/wechat/articles-client.tsx", "utf8"),
    readFile("src/app/wechat/article-new-menu.tsx", "utf8"),
    readFile("src/app/wechat/article-editor.tsx", "utf8"),
    readFile("src/app/wechat/article-image-picker-dialog.tsx", "utf8"),
    readFile("src/app/wechat/article-list.tsx", "utf8"),
    readFile("src/app/wechat/use-article-library.ts", "utf8"),
    readFile("src/app/wechat/use-xiaohongshu-publication.ts", "utf8"),
    readFile("src/app/wechat/use-douyin-publication.ts", "utf8"),
    readFile("src/app/wechat/article-publication-feedback.tsx", "utf8"),
    readFile("src/app/wechat/wechat.css", "utf8"),
    readFile("src/app/globals.css", "utf8"),
  ]);

  assert.match(client, /className="wechat-title-row"/);
  assert.match(client, /aria-label="搜索文章"/);
  assert.match(client, /className="wechat-segment"/);
  assert.doesNotMatch(client, /filteredArticles\.length\} \/ \{library\.articles\.length\} 篇/);
  assert.match(css, /\.wechat-page \{ width: 100%; \}/);
  assert.match(css, /\.wechat-title-row \{ display: flex; align-items: flex-end/);
  assert.match(css, /\.wechat-filter-bar \{ display: grid; grid-template-columns: minmax\(220px, 1fr\) auto;/);
  assert.match(css, /\.wechat-filter-bar input \{ box-sizing: border-box; width: 100%; outline: 0;/);
  assert.match(css, /\.wechat-filter-bar input:hover \{ border-color: rgba\(255, 255, 255, \.2\); background: rgba\(255, 255, 255, \.05\); \}/);
  assert.match(css, /\.wechat-filter-bar input:focus \{ border-color: rgba\(216, 90, 50, \.68\); box-shadow: 0 0 0 3px rgba\(216, 90, 50, \.1\); \}/);
  assert.match(css, /\.wechat-filter-bar \.wechat-segment \{ box-sizing: border-box; display: flex; align-items: center; height: calc\(var\(--button-height\) \+ 2px\); gap: 4px; padding: 0 3px; border: 1px solid var\(--line\)/);
  assert.match(css, /\.wechat-filter-bar button \{ min-height: var\(--button-height\); padding: 0 11px;/);
  assert.match(css, /\.wechat-filter-bar button\[aria-pressed="true"\] \{ border: 0; color: #f4eee7; background: rgba\(216, 90, 50, \.2\); box-shadow: inset 0 0 0 1px rgba\(216, 90, 50, \.28\); \}/);
  assert.match(css, /\.article-card-grid \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.match(globalStyles, /--card-hover-border:rgba\(216,90,50,\.55\)/);
  assert.match(css, /\.article-card:hover\{border-color:var\(--card-hover-border\);transform:translateY\(-1px\)\}/);
  assert.match(css, /\.article-card-actions\{position:absolute;z-index:2;top:8px;right:8px;display:flex;gap:6px;opacity:0;pointer-events:none/);
  assert.match(css, /\.article-card:hover \.article-card-actions,\.article-card:focus-within \.article-card-actions\{opacity:1;pointer-events:auto/);
  assert.match(css, /\.article-card-actions button\{display:grid;width:36px;height:36px;[^}]*border-radius:var\(--control-radius\)/);
  assert.match(css, /\.article-card-actions button\{width:36px;height:36px;min-width:36px;min-height:36px\}/);
  assert.match(css, /@media\(hover:none\),\(pointer:coarse\)\{\.article-card-actions\{opacity:1;pointer-events:auto;transform:none\}\}/);
  assert.match(list, /aria-label=\{`编辑 \$\{article\.title\}`\}/);
  assert.match(list, /aria-label=\{`删除 \$\{article\.title\}`\}/);
  assert.match(list, /aria-label=\{`发布 \$\{article\.title\} 到小红书`\}/);
  assert.match(list, /aria-label=\{`发布 \$\{article\.title\} 到抖音`\}/);
  assert.match(list, /<svg aria-hidden="true" fill="none" viewBox="0 0 24 24">/);
  assert.match(client, /import ArticleEditor from "\.\/article-editor"/);
  assert.match(client, /import ArticleNewMenu from "\.\/article-new-menu"/);
  assert.match(client, /import ArticleList from "\.\/article-list"/);
  assert.match(client, /useArticleLibrary/);
  assert.match(client, /useXiaohongshuPublication/);
  assert.match(client, /useDouyinPublication/);
  assert.match(client, /title="填充到抖音？"/);
  assert.match(client, /<ArticlePublicationFeedback/);
  assert.match(menu, /aria-haspopup="menu"/);
  assert.match(menu, /event\.key === "ArrowDown"/);
  assert.match(menu, /event\.key !== "Escape"/);
  assert.match(editor, /<DialogSurface/);
  assert.match(editor, /<ConfirmationDialog/);
  assert.match(editor, /createArticleRecord/);
  assert.match(editor, /updateArticleRecord/);
  assert.match(editor, /uploadArticleImages/);
  assert.match(editor, /deleteArticleImage/);
  assert.match(picker, /<MultiImageDropzone/);
  assert.match(picker, /returnFocusRef/);
  assert.match(library, /resolveArticleSelection/);
  assert.match(library, /articleDeepLink/);
  assert.match(library, /articleListUrl/);
  assert.match(library, /deleteArticleRecord/);
  for (const controller of [publication, douyinPublication]) {
    assert.match(controller, /from "@\/lib\/publication-bridge"/);
    assert.doesNotMatch(controller, /postMessage\(|click\(/);
  }
  assert.match(feedback, /aria-live="polite"/);
  assert.match(feedback, /role=\{feedback\.tone === "error" \? "alert" : "status"\}/);
});

test("article reader groups source and Finder actions at the bottom of its text area", async () => {
  const [reader, route, css] = await Promise.all([
    readFile("src/app/wechat/article-reader-dialog.tsx", "utf8"),
    readFile("src/app/api/articles/[id]/reveal-folder/route.ts", "utf8"),
    readFile("src/app/wechat/article-editor.css", "utf8"),
  ]);

  assert.match(reader, /revealArticleFolder\(article\.id\)/);
  assert.match(reader, /打开文章文件夹/);
  assert.match(reader, /openingFolder/);
  assert.doesNotMatch(reader, /CloseButton/);
  assert.equal(reader.match(/<ArticleReaderActions article=\{article\}/g)?.length, 2);
  assert.match(reader, /article-reader-copy-actions/);
  assert.match(reader, /<ArticleSourceLink sourceUrl=\{article\.sourceUrl\} \/>/);
  assert.doesNotMatch(reader, /article-reader-toolbar/);
  assert.match(route, /assertTrustedMutationRequest/);
  assert.match(route, /getArticleById/);
  assert.match(route, /articleFolderPath/);
  assert.match(route, /mkdir\(folderPath, \{ recursive: true \}\)/);
  assert.match(route, /openFolderInFinder/);
  assert.match(css, /\.article-reader-copy-actions/);
  assert.match(css, /\.article-carousel-copy\s*\{[^}]*overflow-y: auto/);
  assert.match(css, /\.article-carousel-copy\s*\{[^}]*padding: 20px 25px !important/);
  assert.doesNotMatch(css, /@media \(max-width: 900px\) \{\s*\.article-carousel-copy/);
  assert.doesNotMatch(css, /\.article-reader-toolbar/);
  assert.doesNotMatch(css, /\.article-reader-dialog > \.article-dialog-close/);
  assert.match(css, /\.article-reader-copy-actions \.article-source-link\s*\{[^}]*min-height: 36px/);
  assert.match(reader, /reader-action-button article-folder-open-button/);
  const sharedStyles = await readFile("src/app/globals.css", "utf8");
  assert.match(sharedStyles, /\.reader-action-button\s*\{[^}]*min-height:\s*var\(--button-height\)/);
  assert.match(css, /\.article-folder-open-button/);
});
