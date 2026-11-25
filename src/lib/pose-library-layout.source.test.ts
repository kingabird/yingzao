import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("pose library opens reader and editor dialogs from article-style card actions", async () => {
  const [library, reader, detail, route, styles, globals] = await Promise.all([
    readFile("src/app/poses/poses-client.tsx", "utf8"),
    readFile("src/app/poses/pose-reader-dialog.tsx", "utf8"),
    readFile("src/app/poses/[slug]/pose-detail-client.tsx", "utf8"),
    readFile("src/app/poses/[slug]/page.tsx", "utf8"),
    readFile("src/app/poses/poses.css", "utf8"),
    readFile("src/app/globals.css", "utf8"),
  ]);
  assert.match(library, /<DialogSurface/);
  assert.match(library, /className="pose-title-row"><h1>动作<\/h1><p>把人体动作保存/);
  assert.match(library, /<PoseImageDropzone/);
  assert.match(library, /<PosePublicationDialog/);
  assert.match(library, /aria-label=\{`发布 \$\{pose\.name\} 到小红书`\}/);
  assert.match(library, /aria-label=\{`发布 \$\{pose\.name\} 到抖音`\}/);
  const publicationDialog = await readFile("src/app/poses/pose-publication-dialog.tsx", "utf8");
  assert.match(publicationDialog, /import CloseButton from "@\/app\/components\/close-button"/);
  assert.match(publicationDialog, /<CloseButton aria-label=\{`关闭发布到\$\{label\}弹窗`\}/);
  assert.match(publicationDialog, /data-selected=\{selected\.includes\(variant\.id\)\}/);
  assert.match(publicationDialog, /已选择 \{selected\.length\} \/ \{pose\.variants\.length\} 张/);
  assert.match(publicationDialog, /<i aria-hidden="true" \/>/);
  assert.match(styles, /\.pose-publish-dialog legend i \{[^}]*height:1px;[^}]*background:var\(--line\)/);
  assert.match(styles, /\.pose-publish-variants \{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(styles, /\.pose-publish-variants img \{[^}]*object-fit:cover/);
  assert.match(library, /className="pose-card-actions"/);
  assert.match(library, /setReaderPose\(pose\)/);
  assert.match(library, /setEditorPose\(pose\)/);
  assert.doesNotMatch(library, /使用中/);
  const reviewVisuals = await readFile("src/app/poses/pose-review-visuals.tsx", "utf8");
  assert.match(reviewVisuals, /className="pose-reader-media"/);
  assert.match(reader, /className="pose-reader-copy"/);
  assert.match(reader, /event\.key === "ArrowLeft"/);
  assert.match(detail, /<ConfirmationDialog/);
  assert.match(detail, /<DialogSurface/);
  assert.match(detail, /<MultiImageDropzone/);
  assert.match(detail, /清除当前提示词中对这一版本的引用/);
  assert.match(detail, /className="pose-editor-fields"/);
  assert.match(detail, /className="pose-editor-variants"/);
  assert.match(detail, /<ImageOverlayActions label=/);
  assert.match(detail, /aria-label=\{`将 \$\{variant\.label\} 设为主要参考`\}/);
  assert.match(detail, /aria-label=\{`删除 \$\{variant\.label\}`\}/);
  assert.match(detail, /className="pose-editor-actions"/);
  assert.match(route, /redirect\("\/poses"\)/);
  assert.match(library, /image\.naturalHeight > image\.naturalWidth \? "portrait" : "landscape"/);
  assert.match(library, /ref=\{\(image\) => rememberImageOrientation\(primary\.id, image\)\}/);
  assert.match(library, /pose-card pose-card--\$\{imageOrientation\}/);
  assert.match(styles, /\.pose-card--portrait \.pose-card-open \{[^}]*grid-template-columns: minmax\(0,9fr\) minmax\(0,7fr\)/);
  assert.match(styles, /\.pose-card \{[^}]*aspect-ratio: 1 \/ 1/);
  assert.match(styles, /\.pose-card-image \{[^}]*aspect-ratio: 16 \/ 9/);
  assert.doesNotMatch(styles, /\.pose-card-image \{[^}]*border-bottom/);
  assert.match(styles, /\.pose-card--portrait \.pose-card-copy \{[^}]*grid-template-rows: 46px minmax\(0,1fr\) 44px/);
  assert.match(styles, /@media \(max-width: 680px\)[\s\S]*?\.pose-card--portrait \.pose-card-open \{ grid-template-columns: 1fr/);
  assert.match(styles, /\.pose-card-copy h2 \{[^}]*line-clamp: 2/);
  assert.match(styles, /\.pose-card-copy p \{[^}]*line-clamp: 2/);
  assert.match(styles, /\.pose-reader-dialog \{[^}]*height:var\(--dialog-max-height\);/);
  assert.match(styles, /\.pose-reader-copy \{[^}]*align-self: start;/);
  assert.match(globals, /\.image-overlay-actions \{[^}]*right: 8px;[^}]*bottom: 8px;/);
  assert.match(globals, /\.image-overlay-actions \{[^}]*gap: 4px;/);
  assert.match(globals, /\.image-overlay-actions \.image-overlay-action \{[^}]*width: 36px;[^}]*height: 36px;/);
  assert.match(globals, /\.image-overlay-actions \.image-overlay-action \{[^}]*border: 1px solid[^}]*background: rgba\([^}]*box-shadow:/);
  assert.match(globals, /\.image-overlay-actions \.image-overlay-action:hover:not\(:disabled\) \{[^}]*border-color:[^}]*background:/);
  assert.match(styles, /\.pose-editor-actions \{[^}]*position: sticky;[^}]*bottom:/);
  assert.doesNotMatch(styles, /\.pose-editor-dialog \{[^}]*width:/);
  assert.match(styles, /\.pose-variant-media \{[^}]*background: var\(--bg-deep\)/);
  assert.match(styles, /\.pose-variant-grid img \{[^}]*object-fit: cover;/);
  assert.match(styles, /@media \(max-width: 680px\)[\s\S]*\.pose-grid,\.pose-variant-grid,\.pose-form-grid,\.pose-upload-fields \{ grid-template-columns: 1fr/);
});

test("image prompt editor exposes a searchable visual pose picker without changing video controls", async () => {
  const [editor, picker] = await Promise.all([
    readFile("src/app/prompts/prompt-editor-panel.tsx", "utf8"),
    readFile("src/app/prompts/pose-picker-dialog.tsx", "utf8"),
  ]);
  assert.match(editor, /draft\.mediaType === "image" \? <section className="prompt-pose-control"/);
  assert.match(editor, /独立视觉参考，不写入动作提示词/);
  assert.match(editor, /动作文字仅补充表情、力度或细节/);
  assert.match(picker, /aria-label="搜索动作"/);
  assert.match(picker, /主要参考/);
});

test("action image uploads share a keyboard-accessible drag and drop zone", async () => {
  const dropzone = await readFile("src/app/poses/pose-image-dropzone.tsx", "utf8");
  assert.match(dropzone, /type DragEvent/);
  assert.match(dropzone, /onDrop=\{dropFile\}/);
  assert.match(dropzone, /event\.key === "Enter" \|\| event\.key === " "/);
  assert.match(dropzone, /aria-label="动作图片上传区域"/);
  assert.match(dropzone, /最多 20 MB/);
});
