import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("video project creation uses the shared listbox for aspect ratio", async () => {
  const video = await readFile("src/app/videos/video-projects-client.tsx", "utf8");

  assert.match(video, /import SelectMenu from "@\/app\/components\/select-menu"/);
  assert.match(video, /<SelectMenu ariaLabel="画幅"/);
  assert.match(video, /options=\{aspectRatioOptions\}/);
  assert.doesNotMatch(video, /<select value=\{form\.aspectRatio\}/);
});

test("video project creation restores focus to the button that opened the dialog", async () => {
  const video = await readFile("src/app/videos/video-projects-client.tsx", "utf8");

  assert.match(video, /function openCreateDialog\(trigger: HTMLButtonElement\)/);
  assert.match(video, /createTriggerRef\.current = trigger/);
  assert.doesNotMatch(video, /ref=\{createTriggerRef\}/);
  assert.equal((video.match(/onClick=\{\(event\) => openCreateDialog\(event\.currentTarget\)\}/g) || []).length, 2);
});

test("digital asset business dialogs use shared surfaces and keep pending close paths locked", async () => {
  const dialogs = await Promise.all([
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-upload-dialog.tsx", "utf8"),
  ]);

  for (const dialog of dialogs) {
    assert.match(dialog, /import DialogSurface from "@\/app\/components\/dialog-surface"/);
    assert.match(dialog, /<DialogSurface/);
    assert.match(dialog, /onRequestClose=/);
    assert.match(dialog, /returnFocusRef=/);
    assert.doesNotMatch(dialog, /createPortal/);
    assert.doesNotMatch(dialog, /useAccessibleDialog/);
  }

  assert.match(dialogs[0], /if \(saving\) return/);
  assert.match(dialogs[1], /if \(saving\) return/);
  assert.match(dialogs[2], /if \(saving\) return/);
  assert.match(dialogs[3], /if \(pending\) return/);
});

test("digital asset page dialogs share the same system header and action chrome", async () => {
  const dialogs = await Promise.all([
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-upload-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-link-dialog.tsx", "utf8"),
  ]);
  const chrome = await readFile("src/app/components/dialog-chrome.tsx", "utf8").catch(() => "");

  assert.match(chrome, /export function DialogHeader/);
  assert.match(chrome, /export function DialogActions/);
  assert.match(chrome, /CloseButton/);
  for (const dialog of dialogs) {
    assert.match(dialog, /import \{ DialogActions, DialogHeader \} from "@\/app\/components\/dialog-chrome"/);
    assert.match(dialog, /<DialogHeader/);
    assert.match(dialog, /<DialogActions/);
  }
});

test("digital asset draft abandonment and archival use shared neutral confirmation while restore stays direct", async () => {
  const [createDialog, saveDialog, profileDialog, detail] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
  ]);

  for (const dialog of [createDialog, saveDialog, profileDialog]) {
    assert.match(dialog, /import ConfirmationDialog from "@\/app\/components\/confirmation-dialog"/);
    assert.match(dialog, /mode="neutral"/);
    assert.doesNotMatch(dialog, /window\.confirm/);
  }

  assert.match(detail, /import ConfirmationDialog from "@\/app\/components\/confirmation-dialog"/);
  assert.match(detail, /mode="neutral"/);
  assert.match(detail, /setArchiveConfirmationOpen\(true\)/);
  assert.match(detail, /if \(asset\.status === "archived"\) void updateArchiveStatus\(false\)/);
  assert.doesNotMatch(detail, /window\.confirm/);
});

test("digital asset selectors are fully migrated before the private wrapper is removed", async () => {
  const consumers = await Promise.all([
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-upload-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-grid.tsx", "utf8"),
    readFile("src/app/videos/video-project-association-dialogs.tsx", "utf8"),
  ]);

  for (const consumer of consumers) {
    assert.match(consumer, /import SelectMenu from "@\/app\/components\/select-menu"/);
    assert.doesNotMatch(consumer, /DigitalAssetSelect/);
    assert.doesNotMatch(consumer, /<select/);
  }

  await assert.rejects(readFile("src/app/digital-assets/digital-asset-select.tsx", "utf8"), { code: "ENOENT" });
  await assert.rejects(readFile("src/app/digital-assets/digital-asset-select.module.css", "utf8"), { code: "ENOENT" });
});

test("prompt detail uses the shared listbox and a neutral confirmation before restoring collected text", async () => {
  const [editor, controller, dialogs] = await Promise.all([
    readFile("src/app/prompts/prompt-editor-panel.tsx", "utf8"),
    readFile("src/app/prompts/use-prompt-detail.ts", "utf8"),
    readFile("src/app/prompts/prompt-detail-dialogs.tsx", "utf8"),
  ]);

  assert.match(editor, /import SelectMenu from "@\/app\/components\/select-menu"/);
  assert.match(editor, /<SelectMenu ariaLabel="提示词类型"/);
  assert.doesNotMatch(editor, /<select value=\{draft\.mediaType\}/);
  assert.doesNotMatch(controller, /window\.confirm/);
  assert.match(dialogs, /mode=\{confirmationTarget === "restore-source-text" \? "neutral" : "danger"\}/);
  assert.match(dialogs, /returnFocusRef=\{confirmationTarget === "restore-source-text" \? restoreSourceTextTriggerRef : undefined\}/);
});

test("prompt styles keep upload content rules but remove shared dialog shells", async () => {
  const styles = await readFile("src/app/prompts/prompts.css", "utf8");

  assert.doesNotMatch(styles, /\.confirmation-backdrop/);
  assert.doesNotMatch(styles, /\.confirmation-dialog/);
  assert.doesNotMatch(styles, /\.image-upload-dialog/);
  assert.match(styles, /\.image-upload-heading/);
  assert.match(styles, /\.image-upload-actions/);
});

test("text fields share the prompt search focus treatment across the project", async () => {
  const [globals, designSystem] = await Promise.all([
    readFile("src/app/globals.css", "utf8"),
    readFile("docs/design-system.md", "utf8"),
  ]);

  assert.match(globals, /--field-focus-border:rgba\(216,90,50,\.68\)/);
  assert.doesNotMatch(globals, /--field-focus-ring:/);
  assert.match(globals, /input[^,]*:not\(\[type="checkbox"\]\)/);
  assert.match(globals, /textarea,\s*select\s*\):focus \{/);
  assert.match(globals, /border-color: var\(--field-focus-border\) !important/);
  assert.match(globals, /box-shadow: none !important/);
  assert.match(designSystem, /全站文本输入框、文本域和原生下拉框统一复用提示词搜索框样式/);
});

test("digital asset styles retain sticky actions without private modal shells", async () => {
  const [assetCss, dialogChromeCss, saveCss] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
    readFile("src/app/components/dialog-chrome.module.css", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.module.css", "utf8"),
  ]);

  assert.match(assetCss, /\.asset-dialog > footer \{[^}]*position: sticky/);
  assert.match(dialogChromeCss, /\.actions \{[^}]*position: sticky/);
  assert.doesNotMatch(assetCss, /\.asset-(?:upload|profile|link)-dialog-(?:heading|close|actions)/);
  assert.doesNotMatch(assetCss, /\.asset-dialog-backdrop/);
  assert.doesNotMatch(assetCss, /\.asset-upload-backdrop/);
  assert.doesNotMatch(assetCss, /\.asset-profile-backdrop/);
  assert.doesNotMatch(assetCss, /\.asset-reference-delete-backdrop/);
  assert.doesNotMatch(saveCss, /\.backdrop/);
  assert.doesNotMatch(saveCss, /\.dialog \{/);
});

test("digital asset detail wires deletion and archival through the tested dialog action orchestrators", async () => {
  const [detail, accessibleDialog] = await Promise.all([
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
    readFile("src/app/components/use-accessible-dialog.ts", "utf8"),
  ]);

  assert.match(detail, /runReferenceDeleteMutation/);
  assert.match(detail, /successFocusTarget: referenceUploadTriggerRef\.current/);
  assert.match(detail, /ref=\{referenceUploadTriggerRef\}/);
  assert.match(detail, /runArchiveStatusMutation/);
  assert.match(accessibleDialog, /createDialogReturnTargetResolver/);
  assert.match(accessibleDialog, /const resolveReturnTarget = createDialogReturnTargetResolver\(returnFocusRef, fallbackReturnTarget\)/);
  assert.match(accessibleDialog, /requestAnimationFrame\(\(\) => \{\s*const returnTarget = resolveReturnTarget\(\)/);
});

test("icon-only close controls use the shared SVG glyph and asset actions do not inherit horizontal padding", async () => {
  const closeControlFiles = [
    "src/app/wechat/article-editor.tsx",
    "src/app/components/image-preview-dialog-frame.tsx",
    "src/app/poses/[slug]/pose-detail-client.tsx",
    "src/app/wechat/article-publication-feedback.tsx",
    "src/app/poses/pose-reader-dialog.tsx",
    "src/app/videos/video-projects-client.tsx",
    "src/app/wechat/article-image-picker-dialog.tsx",
    "src/app/prompts/article-picker-dialog.tsx",
    "src/app/digital-assets/digital-asset-reference-upload-dialog.tsx",
    "src/app/prompts/image-upload-dialog.tsx",
    "src/app/components/dialog-chrome.tsx",
    "src/app/videos/video-project-dialogs.tsx",
    "src/app/poses/pose-image-dropzone.tsx",
    "src/app/components/multi-image-dropzone.tsx",
  ];
  const [closeButton, globals, assetCss, ...consumers] = await Promise.all([
    readFile("src/app/components/close-button.tsx", "utf8").catch(() => ""),
    readFile("src/app/globals.css", "utf8"),
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
    ...closeControlFiles.map((file) => readFile(file, "utf8")),
  ]);

  assert.match(closeButton, /<svg/);
  assert.match(closeButton, /M6 6l12 12M18 6L6 18/);
  assert.match(globals, /\.close-icon-button/);
  assert.doesNotMatch(assetCss, /\.asset-detail-actions button,\s*\n/);

  for (const consumer of consumers) {
    assert.match(consumer, /import CloseButton from "@\/app\/components\/close-button"/);
    assert.doesNotMatch(consumer, />\s*×\s*<\/button>/);
  }
});
