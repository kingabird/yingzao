import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("asset detail groups its summary beside the title and exposes actions through one overflow menu", async () => {
  const detail = await readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8");

  assert.match(detail, /className="asset-detail-title-row"[\s\S]*?<h1>\{asset\.name\}<\/h1>[\s\S]*?<p>\{asset\.summary/);
  assert.match(detail, /aria-haspopup="menu"/);
  assert.match(detail, /aria-label="更多资产操作"/);
  assert.doesNotMatch(detail, />\{asset\.status === "active" \? "使用中"/);
});

test("digital asset dialogs use the shared surface for keyboard containment and focus restoration", async () => {
  const [surface, createDialog, saveDialog, profileDialog, uploadDialog] = await Promise.all([
    readFile("src/app/components/dialog-surface.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-upload-dialog.tsx", "utf8"),
  ]);

  assert.match(surface, /useAccessibleDialog/);
  for (const dialog of [createDialog, saveDialog, profileDialog, uploadDialog]) {
    assert.match(dialog, /import DialogSurface from "@\/app\/components\/dialog-surface"/);
    assert.match(dialog, /returnFocusRef=\{/);
    assert.doesNotMatch(dialog, /createPortal/);
    assert.doesNotMatch(dialog, /useAccessibleDialog/);
    assert.doesNotMatch(dialog, /aria-modal="true"/);
  }
});

test("long digital asset dialogs keep the system viewport inset", async () => {
  const assetCss = await readFile("src/app/digital-assets/digital-assets.css", "utf8");

  assert.doesNotMatch(assetCss, /\.asset-(?:profile|link|codex)-dialog[^{}]*\{[^}]*max-height:/);
});

test("first-time asset creation uses progressive disclosure and inline name feedback", async () => {
  const dialog = await readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8");
  assert.match(dialog, /asset-optional-fields/);
  assert.match(dialog, /详细信息，可在创建后的资产页继续补充/);
  assert.match(dialog, /aria-invalid=\{Boolean\(nameError\)\}/);
  assert.match(dialog, /尚未创建数字资产，关闭后会放弃当前填写内容/);
  assert.doesNotMatch(dialog, /profileFieldsFor\(draft\.kind\)/);
});

test("digital asset buttons use the shared 36px size", async () => {
  const [assetCss, saveCss, frameCss] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.module.css", "utf8"),
    readFile("src/app/components/app-frame.css", "utf8"),
  ]);
  assert.match(assetCss, /\.asset-segment button \{ min-height: var\(--button-height\)/);
  assert.match(assetCss, /\.asset-link-list button \{ min-height: var\(--button-height\)/);
  assert.match(saveCss, /\.trigger \{ min-height: var\(--button-height\)/);
  assert.match(frameCss, /\.global-nav-link \{[\s\S]*?min-height: var\(--button-height\)/);
  assert.match(frameCss, /\.global-mobile-nav-link \{[\s\S]*?min-height: var\(--button-height\)/);
});

test("digital asset type filter keeps its 36px buttons inside the bordered segment", async () => {
  const [client, assetCss] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
  ]);
  assert.match(client, /const assetKindFilters = \["all", \.\.\.Object\.keys\(DIGITAL_ASSET_KIND_LABELS\)\]/);
  assert.match(client, /人物、服饰、产品和建筑/);
  assert.match(assetCss, /\.asset-card\[data-kind="outfit"\] \.asset-identity-rail/);
  assert.match(assetCss, /\.asset-segment \{ box-sizing: border-box; display: flex; align-items: center; height: calc\(var\(--button-height\) \+ 2px\);/);
  assert.match(assetCss, /\.asset-segment button \{ min-height: var\(--button-height\); padding: 0 11px;/);
});

test("digital asset library uses a full-width four-column desktop layout", async () => {
  const [client, assetCss] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
  ]);

  assert.match(client, /asset-library-title-row/);
  assert.match(assetCss, /\.asset-library-page \{ width: 100%; \}/);
  assert.match(assetCss, /\.asset-library-title-row \{ display: flex; align-items: flex-end/);
  assert.match(assetCss, /\.asset-card-grid \{ display: grid; grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(assetCss, /@media \(max-width: 780px\)[\s\S]*?\.asset-library-title-row \{ align-items: flex-start; flex-direction: column/);
});

test("digital asset detail persists the reference set selected by its link dialog", async () => {
  const detail = await readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8");
  assert.match(detail, /referenceIds: linkReferenceIds/);
});

test("digital asset links open from an accessible add button into a shared dialog", async () => {
  const [detail, assetCss] = await Promise.all([
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
  ]);

  assert.match(detail, /aria-label="添加关联" className="asset-link-add-trigger"/);
  assert.match(detail, /ref=\{linkDialogTriggerRef\}/);
  assert.match(detail, /<DigitalAssetLinkDialog/);
  assert.doesNotMatch(detail, /<form className="asset-link-form"/);
  assert.match(assetCss, /\.asset-link-add-trigger \{[^}]*width: var\(--button-height\);[^}]*height: var\(--button-height\)/);
});

test("character reference gallery exposes fixed category tabs and editable classifications", async () => {
  const detail = await readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8");
  assert.match(detail, /role="tablist"/);
  assert.match(detail, /aria-selected=/);
  assert.match(detail, /referenceCategoriesFor\(asset\.kind\)/);
  assert.match(detail, /changeReferenceCategory/);
  assert.match(detail, /无法更新参考图分类/);
});

test("asset profile is summarized in the hero and edited through an accessible dialog", async () => {
  const [detail, dialog, dialogChromeCss] = await Promise.all([
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/components/dialog-chrome.module.css", "utf8"),
  ]);

  assert.match(detail, /aria-label="资产档案摘要"/);
  assert.match(detail, /asset-profile-edit-trigger/);
  assert.match(detail, /DigitalAssetProfileDialog/);
  assert.doesNotMatch(detail, /<form className="asset-profile-form"/);
  assert.match(dialog, /<DialogSurface/);
  assert.match(dialog, /onRequestClose=\{requestClose\}/);
  assert.match(dialog, /data-dialog-initial-focus/);
  assert.match(dialog, /尚未保存的修改/);
  assert.match(dialog, /<ConfirmationDialog/);
  assert.match(dialog, /mode="neutral"/);
  assert.doesNotMatch(dialog, /window\.confirm/);
  assert.match(dialog, /profileFieldsFor\(draft\.kind\)/);
  assert.match(dialogChromeCss, /\.close \{[^}]*width: var\(--button-height\);[^}]*height: var\(--button-height\)/);
  assert.match(dialogChromeCss, /\.actions \{[^}]*position: sticky/);
  assert.match(dialogChromeCss, /@media \(max-width: 780px\)[\s\S]*?\.actions/);
});

test("reference uploads open in a dedicated dialog instead of an inline form", async () => {
  const detail = await readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8");

  assert.match(detail, /DigitalAssetReferenceUploadDialog/);
  assert.match(detail, /asset-reference-upload-trigger/);
  assert.doesNotMatch(detail, /<form className="asset-inline-form" onSubmit=\{uploadReferences\}/);
});

test("reference picker keeps checkbox semantics but shows selection through the card frame only", async () => {
  const assetCss = await readFile("src/app/digital-assets/digital-assets.css", "utf8");
  assert.match(assetCss, /\.asset-link-reference-options label\[data-selected="true"\] \{ border-color: #d85a32/);
  assert.match(assetCss, /\.asset-link-reference-options input \{[^}]*opacity: 0; pointer-events: none/);
  assert.match(assetCss, /label:has\(input:focus-visible\)/);
  assert.doesNotMatch(assetCss, /\.asset-link-reference-options input::after/);
  assert.doesNotMatch(assetCss, /accent-color: var\(--accent\)/);
});

test("every digital asset dropdown consumes the shared listbox and its scoped visual tokens", async () => {
  const [client, saveDialog, profileDialog, referenceGrid, uploadDialog, selectStyles, dialogStyles, globalStyles] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets-client.tsx", "utf8"),
    readFile("src/app/digital-assets/save-as-digital-asset-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-profile-dialog.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-grid.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-upload-dialog.tsx", "utf8"),
    readFile("src/app/components/select-menu.module.css", "utf8"),
    readFile("src/app/components/dialog-surface.module.css", "utf8"),
    readFile("src/app/globals.css", "utf8"),
  ]);

  for (const consumer of [client, saveDialog, profileDialog, referenceGrid, uploadDialog]) {
    assert.match(consumer, /import SelectMenu from "@\/app\/components\/select-menu"/);
    assert.doesNotMatch(consumer, /<select/);
    assert.doesNotMatch(consumer, /DigitalAssetSelect/);
  }
  assert.match(selectStyles, /--listbox-surface:/);
  assert.match(dialogStyles, /--dialog-z-index:/);
  assert.doesNotMatch(globalStyles, /--listbox-/);
  assert.doesNotMatch(globalStyles, /--dialog-/);
});

test("reference gallery uses shared preview and shared dangerous confirmation with an exact deletion boundary", async () => {
  const [detail, dialogs, sharedPreview, route, assetCss, globals, referenceGrid] = await Promise.all([
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-dialogs.tsx", "utf8"),
    readFile("src/app/components/image-preview-dialog.tsx", "utf8"),
    readFile("src/app/api/digital-assets/[id]/references/[referenceId]/route.ts", "utf8"),
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
    readFile("src/app/globals.css", "utf8"),
    readFile("src/app/digital-assets/digital-asset-reference-grid.tsx", "utf8"),
  ]);

  assert.match(referenceGrid, /aria-label=\{`放大查看/);
  assert.match(detail, /ImagePreviewDialog/);
  assert.match(detail, /digitalAssetReferencePreview/);
  assert.match(detail, /DigitalAssetReferenceDeleteDialog/);
  assert.doesNotMatch(detail, /\bfetch\s*\(/);
  assert.match(dialogs, /import ConfirmationDialog from "@\/app\/components\/confirmation-dialog"/);
  assert.match(sharedPreview, /bindPromptPreviewKeyboardShortcuts/);
  assert.match(sharedPreview, /nextPromptPreviewZoom/);
  assert.match(sharedPreview, /useAccessibleDialog/);
  assert.match(dialogs, /<ConfirmationDialog/);
  assert.match(dialogs, /mode="danger"/);
  assert.match(dialogs, /只会删除数字资产自己的参考图文件/);
  assert.match(dialogs, /不会删除来源图片、提示词结果、创意项目物料或用户原始文件/);
  assert.match(route, /export async function DELETE/);
  assert.match(referenceGrid, /<ImageOverlayActions label=/);
  assert.match(globals, /\.image-overlay-actions \{[^}]*right: 8px;[^}]*bottom: 8px;[^}]*opacity: 0;[^}]*pointer-events: none/);
  assert.match(globals, /\.image-overlay-host:hover \.image-overlay-actions/);
  assert.match(globals, /@media \(hover: none\), \(pointer: coarse\)/);
  assert.doesNotMatch(assetCss, /\.asset-reference-preview-zoom \{/);
});

test("asset detail exposes a guarded Finder folder action", async () => {
  const [detail, route] = await Promise.all([
    readFile("src/app/digital-assets/[slug]/digital-asset-detail-client.tsx", "utf8"),
    readFile("src/app/api/digital-assets/[id]/reveal-folder/route.ts", "utf8"),
  ]);

  assert.match(detail, /打开文件夹/);
  assert.match(detail, /openingFolder/);

  assert.match(route, /assertTrustedMutationRequest/);
  assert.match(route, /getDigitalAssetById/);
  assert.match(route, /digitalAssetReferencePath/);
  assert.match(route, /openFolderInFinder/);
});
