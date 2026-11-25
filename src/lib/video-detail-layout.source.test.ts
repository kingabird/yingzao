import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function readVideoWorkspace() {
  const sources = await Promise.all([
    readFile("src/app/videos/video-project-workspace.tsx", "utf8"),
    readFile("src/app/videos/use-video-project-editor.ts", "utf8"),
    readFile("src/app/videos/use-video-project-associations.ts", "utf8"),
    readFile("src/app/videos/use-video-project-dialogs.ts", "utf8"),
    readFile("src/app/videos/use-video-project-media.ts", "utf8"),
    readFile("src/app/videos/use-video-project-versions.ts", "utf8"),
    readFile("src/app/videos/video-project-workspace-view.tsx", "utf8"),
    readFile("src/app/videos/video-project-dialogs.tsx", "utf8"),
    readFile("src/app/videos/workspace/project-overview-stage.tsx", "utf8"),
    readFile("src/app/videos/workspace/storyboard-stage.tsx", "utf8"),
    readFile("src/app/videos/video-workspace-presentation.tsx", "utf8"),
    readFile("src/app/videos/workspace/package-review-stages.tsx", "utf8"),
    readFile("src/app/videos/workspace/project-context-rail.tsx", "utf8"),
  ]);
  return sources.join("\n");
}

test("video detail presents each shot as left-side text with right-side keyframes", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /<div className="video-shot-frames"[\s\S]*?<div className="video-shot-prompt">/);
  assert.match(workspace, /title="分镜脚本"/);
  assert.doesNotMatch(workspace, /title="脚本与关键帧"/);
  assert.match(css, /\.video-stage-section \.video-shot-card\{[^}]*display:grid;grid-template-columns:minmax\(0,1\.5fr\) minmax\(190px,\.72fr\)/);
  assert.match(css, /\.video-stage-section \.video-shot-prompt\{grid-column:1;grid-row:2/);
  assert.match(css, /\.video-stage-section \.video-shot-prompt\{[^}]*padding:16px 24px 24px\}/);
  assert.match(css, /\.video-stage-section \.video-shot-frames\{grid-column:2;grid-row:1\s*\/\s*span\s*2/);
  assert.match(css, /#stage-storyboard \.video-shot-cards\{[^}]*border-top:1px solid var\(--line\)/);
  assert.match(css, /\.video-shot-cards>li\+li \.video-shot-card\{border-top:1px solid var\(--line\)/);
  assert.match(css, /\.video-stage-section \.video-shot-card\{[^}]*border:0;[^}]*border-radius:0;[^}]*background:transparent/);
  assert.match(css, /\.video-stage-section \.video-shot-card>header\{[^}]*border-bottom:1px solid var\(--line\)/);
  assert.match(css, /#stage-storyboard\{[^}]*padding:var\(--video-storyboard-edge\) 0 0/);
  assert.doesNotMatch(workspace, /关键帧 \{shot\.frames\.length\} 张/);
  assert.match(css, /\.video-shot-frames\{grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,120px\),1fr\)\);align-content:start;grid-auto-rows:auto/);
  assert.match(css, /\.video-shot-frames\{grid-column:2;grid-row:1 \/ span 2;align-self:start;min-width:0;overflow:hidden;box-sizing:border-box;[^}]*padding:24px/);
  assert.match(css, /\.video-shot-frames figure\{width:100%;max-width:100%;height:auto;min-width:0;min-height:0;aspect-ratio:16\/9\}/);
  assert.match(css, /\.video-shot-frames figure \.video-frame-preview-trigger,\.video-stage-section \.video-shot-frames figure img\{width:100%;max-width:100%;height:100%\}/);
  assert.match(css, /\.video-shot-frames figure img\{aspect-ratio:auto;object-fit:contain\}/);
});

test("video keyframe deletion follows the hover and focus-visible right-bottom control pattern", async () => {
  const [workspace, globals] = await Promise.all([
    readFile("src/app/videos/workspace/storyboard-stage.tsx", "utf8"),
    readFile("src/app/globals.css", "utf8"),
  ]);

  assert.match(workspace, /<ImageOverlayActions label=/);
  assert.match(globals, /\.image-overlay-actions \{[^}]*right: 8px;[^}]*bottom: 8px;[^}]*opacity: 0;[^}]*pointer-events: none/);
  assert.match(globals, /\.image-overlay-host:hover \.image-overlay-actions,[\s\S]*?\.image-overlay-host:focus-within \.image-overlay-actions/);
  assert.match(globals, /@media \(hover: none\), \(pointer: coarse\)[\s\S]*?\.image-overlay-actions \{ opacity: 1; pointer-events: auto/);
});

test("video association dialogs grow from a stable minimum up to the editor dialog height", async () => {
  const [css, associationStyles] = await Promise.all([
    readFile("src/app/videos/videos.css", "utf8"),
    readFile("src/app/components/association-option-card.module.css", "utf8"),
  ]);

  assert.match(css, /\.video-association-dialog\{[^}]*min-height:min\(560px,var\(--dialog-max-height\)\);overflow:auto/);
  assert.match(css, /\.video-association-dialog>form\{[^}]*min-height:inherit/);
  assert.match(css, /\.video-association-dialog-actions\{[^}]*margin-top:auto/);
  assert.match(associationStyles, /\.grid\{[^}]*max-height:554px/);
  assert.match(css, /@media\(max-width:600px\)\{[\s\S]*?\.video-association-dialog\{[^}]*min-height:min\(520px,var\(--dialog-max-height\)\)/);
});

test("the shared dialog surface owns the 25px desktop inset", async () => {
  const [surfaceCss, videoCss] = await Promise.all([
    readFile("src/app/components/dialog-surface.module.css", "utf8"),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(surfaceCss, /\.surface\{[^}]*--dialog-surface-padding:25px;[^}]*padding:var\(--dialog-surface-padding\)/);
  assert.match(surfaceCss, /@media\(max-width:780px\)\{[\s\S]*?\.surface\{[^}]*--dialog-surface-padding:20px/);
  assert.match(videoCss, /\.video-association-dialog>form\{[^}]*padding:0/);
  assert.doesNotMatch(videoCss, /\.video-association-dialog\{padding:/);
  assert.doesNotMatch(videoCss, /@media\(max-width:600px\)\{[\s\S]*?\.video-association-dialog>form\{[^}]*padding:/);
});

test("sticky dialog actions follow the shared surface inset", async () => {
  const [assetCss, videoCss, articleCss] = await Promise.all([
    readFile("src/app/digital-assets/digital-assets.css", "utf8"),
    readFile("src/app/videos/videos.css", "utf8"),
    readFile("src/app/wechat/wechat.css", "utf8"),
  ]);

  for (const css of [assetCss, videoCss, articleCss]) {
    assert.match(css, /var\(--dialog-surface-padding\)/);
  }
});

test("video keyframes open in the shared image preview without changing delete behavior", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /import ImagePreviewDialog from "\.\.\/components\/image-preview-dialog"/);
  assert.match(workspace, /import type \{ ImagePreviewItem \} from "\.\.\/components\/image-preview-dialog"/);
  assert.match(workspace, /const \[previewFrameId, setPreviewFrameId\] = useState<string \| null>\(null\)/);
  assert.match(workspace, /className="video-frame-preview-trigger"/);
  assert.match(workspace, /aria-label=\{`放大查看关键帧：\$\{frame\.label\}`\}/);
  assert.match(workspace, /<ImagePreviewDialog onActiveChange=\{setPreviewFrameId\} onClose=\{\(\) => setPreviewFrameId\(null\)\} preview=\{framePreview\} returnFocusRef=\{framePreviewTriggerRef\}/);
  assert.match(css, /\.video-stage-section \.video-frame-preview-trigger\{[^}]*cursor:zoom-in/);
  assert.match(css, /\.video-stage-section \.video-frame-preview-trigger:focus-visible\{[^}]*outline:2px solid var\(--orange\)/);
});

test("video script display separates each populated prompt field with a blank line", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /function splitVideoShotPromptFields\(shot: VideoShot\)/);
  assert.match(workspace, /split\(\/\\n\(\?=\(\?:画面提示词\|叙事目的\|动作与情绪\|镜头语言\|声音提示\|避免\)：\)\/\)/);
  assert.match(workspace, /<div className="video-shot-prompt-fields">\s*\{fields\.map/);
  assert.match(css, /\.video-stage-section \.video-shot-prompt-fields\{display:grid;gap:12px\}/);
  assert.match(css, /\.video-stage-section \.video-shot-prompt-fields p,\.video-stage-section \.video-shot-prompt-empty\{[^}]*font-size:14px/);
});

test("project overview fills its reading column with a concise shot outline", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /const scriptOutline = project\.shots\.map\(\(shot\) =>/);
  assert.match(workspace, /const \[outputHeight, setOutputHeight\] = useState<number \| null>\(null\);/);
  assert.match(workspace, /const outputSectionRef = useRef<HTMLElement \| null>\(null\);/);
  assert.match(workspace, /const outputMedia = output\.querySelector<HTMLElement>\("\.video-project-output-media, \.video-project-output-empty"\);/);
  assert.match(workspace, /setOutputHeight\(Math\.ceil\(outputMedia\.getBoundingClientRect\(\)\.height\)\);/);
  assert.match(workspace, /const animationFrame = requestAnimationFrame\(measure\);/);
  assert.match(workspace, /cancelAnimationFrame\(animationFrame\);/);
  assert.match(workspace, /const observer = new ResizeObserver\(measure\);\s*observer\.observe\(outputMedia\);/);
  assert.match(workspace, /style=\{outputHeight \? \{ height: outputHeight \} : undefined\}/);
  assert.match(workspace, /className="video-project-script-outline"/);
  assert.doesNotMatch(workspace, /显示更多|收起梗概|scriptOutlineExpanded|scriptOutlineTruncated/);
  assert.match(workspace, /<h2 id="video-project-script-outline-heading">\s*脚本梗概\s*<\/h2>/);
  assert.match(workspace, /shot\.purpose \|\| shot\.actionEmotion \|\| "待补充叙事目的。"/);
  assert.match(css, /\.video-project-script-outline\{display:grid;gap:10px;margin-top:28px/);
  assert.match(css, /\.video-project-script-outline ol\{display:grid;gap:0;margin:0;padding:0;border-top:1px solid var\(--line\)/);
  assert.match(css, /\.video-project-record-copy\{min-height:0;overflow:hidden\}/);
  assert.match(css, /\.video-project-script-outline\{flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:contain;align-content:start;scrollbar-gutter:stable\}/);
  assert.match(css, /\.video-project-script-outline ol\{align-content:start\}/);
  assert.doesNotMatch(css, /video-project-script-outline-toggle|video-project-script-outline\.is-expanded/);
  assert.doesNotMatch(css, /content:"情节 ";/);
  assert.doesNotMatch(css, /content:"镜头 ";/);
});

test("workflow numbering stays in the rail while detail sequences are named", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /function StageHeading\(\{ title, description, state, meta, action \}/);
  assert.match(css, /\.video-project-preview-kicker>span\{display:none\}/);
  assert.match(css, /#stage-storyboard>\.video-stage-heading\{display:none\}/);
  assert.match(css, /\.video-project-script-outline li\{grid-template-columns:28px minmax\(0,1fr\)\}/);
});

test("storyboard keeps tabs as scene switchers and edits the active scene from its title", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /const \[activeSceneId, setActiveSceneId\] = useState<string \| null>/);
  assert.match(workspace, /const activeSceneGroup = sceneGroups\.find\(\(group\) => group\.scene\.id === activeSceneId\) \|\| sceneGroups\[0\] \|\| null;/);
  assert.match(workspace, /role="tablist" aria-label="场次切换"/);
  assert.match(workspace, /className="video-scene-tab-bar"/);
  assert.match(workspace, /role="tab"/);
  assert.match(workspace, /aria-selected=\{activeSceneGroup\?\.scene\.id === scene\.id\}/);
  assert.match(workspace, /title=\{scene\.title\}/);
  assert.match(workspace, /role="tabpanel"/);
  assert.match(workspace, /\{activeSceneGroup \? \(/);
  assert.match(workspace, /activeSceneGroup\.shots\.map/);
  assert.doesNotMatch(workspace, /className="video-scene-tab-edit"/);
  assert.match(workspace, /className="video-scene-heading"/);
  assert.match(workspace, /activeSceneGroup\.scene\.title/);
  assert.match(workspace, /className="video-scene-heading-edit"/);
  assert.match(workspace, /className="video-scene-tab-add"/);
  assert.doesNotMatch(workspace, /useEffect\(\(\) => \{\s*if \(activeSceneGroup\?\.scene\.id !== activeSceneId\) setActiveSceneId/);
  assert.match(css, /\.video-scene-tab-bar\{[^}]*display:flex/);
  assert.match(css, /\.video-scene-tabs\{[^}]*flex:1;[^}]*overflow-x:auto/);
  assert.doesNotMatch(css, /\.video-scene-tab\[data-tooltip\]:hover:after/);
  assert.match(css, /\.video-scene-heading-edit,\.video-scene-tab-add\{[^}]*width:var\(--button-height\);[^}]*height:var\(--button-height\)/);
  assert.match(css, /\.video-scene-tab-add\{[^}]*flex:none/);
});

test("video project controls share the 36px action system", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.equal((workspace.match(/className="video-primary-action"/g) || []).length, 2);
  assert.equal((workspace.match(/className="video-secondary-action"/g) || []).length, 2);
  assert.match(css, /\.video-primary-action\{[^}]*min-height:var\(--button-height\);[^}]*border-radius:var\(--control-radius\)/);
  assert.match(css, /\.video-project-version-trigger\{[^}]*min-height:var\(--button-height\)/);
});

test("storyboard begins at its container edge and overview uses a shared inset", async () => {
  const css = await readFile("src/app/videos/videos.css", "utf8");

  assert.match(css, /#stage-storyboard\{padding-top:0\}/);
  assert.match(css, /#stage-storyboard \.video-shot-cards\{border-top:0\}/);
  assert.match(css, /\.video-project-record\{--video-project-record-inset:clamp\(20px,2\.5vw,28px\);gap:var\(--video-project-record-inset\);padding:var\(--video-project-record-inset\)\}/);
});

test("video detail keeps navigation and draft saving inside their respective flows", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.doesNotMatch(workspace, />返回项目列表<\//);
  assert.doesNotMatch(workspace, /className="video-project-footer"/);
  assert.doesNotMatch(workspace, />保存草稿<\//);
  assert.doesNotMatch(css, /\.video-project-footer/);
});

test("desktop video context rail remains reachable in short viewports", async () => {
  const css = await readFile("src/app/videos/videos.css", "utf8");

  assert.match(css, /\.video-project-context\{[^}]*max-height:calc\(100dvh - 36px\);[^}]*overflow-y:auto;[^}]*overscroll-behavior-y:contain;[^}]*scrollbar-gutter:stable/);
  assert.match(css, /@media\(max-width:1180px\)\{[\s\S]*?\.video-project-context\{[^}]*max-height:none;[^}]*overflow:visible;[^}]*scrollbar-gutter:auto/);
});

test("video detail exposes an automatic project-status menu and a guarded Finder action", async () => {
  const [workspace, css, route] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
    readFile("src/app/api/video-projects/[id]/reveal-folder/route.ts", "utf8"),
  ]);

  assert.match(workspace, /const projectStatus = !project\.shots\.length/);
  assert.match(workspace, /className="video-project-management"/);
  assert.match(workspace, /打开项目文件夹/);
  assert.match(workspace, /revealVideoProjectFolder\(project\.id\)/);
  assert.match(css, /\.video-project-management-menu\{[^}]*position:absolute;z-index:80/);
  assert.match(route, /assertTrustedMutationRequest/);
  assert.match(route, /getVideoProjectById/);
  assert.match(route, /videoProjectFolderPath/);
  assert.match(route, /openFolderInFinder/);
});

test("video detail lists project documents in the context rail and opens them in the shared dialog", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /const \[openDocumentId, setOpenDocumentId\] = useState<string \| null>\(null\)/);
  assert.match(workspace, /const selectedDocument = project\.documents\?\.find\(\(document\) => document\.id === openDocumentId\) \|\| null;/);
  assert.match(workspace, /className="video-context-section video-context-documents"/);
  assert.match(workspace, /<h3>项目文档<\/h3>/);
  assert.match(workspace, /className="video-context-document-button"/);
  assert.match(workspace, /onClick=\{\(event\) => \{\s*documentDialogTriggerRef\.current = event\.currentTarget;\s*setOpenDocumentId\(document\.id\);/);
  assert.match(workspace, /<DialogSurface[\s\S]*?className="video-document-dialog"[\s\S]*?open=\{Boolean\(selectedDocument\)\}/);
  assert.match(workspace, /selectedDocument\.body\.split\(\/\\n\\s\*\\n\/\)/);
  assert.match(workspace, /const documentImageUrl = \(documentId: string, imageId: string\) =>\s*`\/api\/video-projects\/\$\{project\.id\}\/documents\/\$\{documentId\}\/images\/\$\{imageId\}\/file`;/);
  assert.match(css, /\.video-context-document-button\{[^}]*min-height:44px/);
  assert.match(css, /\.video-document-dialog\{[^}]*width:min\(760px,calc\(100vw - 32px\)\)/);
});

test("each shot owns an accessible overflow menu that inserts a new shot immediately below it", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /aria-haspopup="menu"/);
  assert.match(workspace, /role="menu"/);
  assert.match(workspace, /编辑镜头/);
  assert.match(workspace, /添加图片/);
  assert.match(workspace, /在下方添加镜头/);
  assert.match(workspace, /function addShot\(trigger: HTMLButtonElement, afterShotId\?: string/);
  assert.match(workspace, /const insertionIndex = originatingIndex < 0 \? project\.shots\.length : originatingIndex \+ 1/);
  assert.match(workspace, /setShotDraft\(\{ isNew: true, insertionIndex, shot \}\)/);
  assert.match(css, /\.video-shot-menu-list\{[^}]*position:absolute/);
  assert.match(css, /\.video-shot-menu-trigger\{[^}]*width:36px!important;[^}]*height:36px!important/);
  assert.match(css, /@media\(max-width:850px\)\{#stage-storyboard[\s\S]*?\.video-stage-section \.video-shot-prompt\{grid-row:auto/);
});

test("shot edits stay in a dialog draft until the API confirms the save", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /const \[shotDraft, setShotDraft\] = useState<VideoShotDraft \| null>\(null\)/);
  assert.match(workspace, /prompt: extractVideoShotImagePrompt\(shot\.prompt\)/);
  assert.match(workspace, /function saveShot\(\) \{[\s\S]*?const saved = await saveProject\([\s\S]*?applyVideoShotDraft\(project, \{ \.\.\.shotDraft, shot: savedShot \}\),[\s\S]*?true,[\s\S]*?true,[\s\S]*?\);[\s\S]*?if \(saved\) setLastSavedShotId\(savedShot\.id\);/);
  assert.match(workspace, /const savedShot = \{\s*\.\.\.shotDraft\.shot,\s*prompt: normalizeVideoShotPrompt\(shotDraft\.shot\.prompt\),?\s*\};/);
  assert.match(workspace, /<label>\s*叙事目的\s*<textarea[\s\S]*?rows=\{3\}[\s\S]*?value=\{editingShot\.purpose\}/);
  assert.match(workspace, /<label>\s*动作与情绪\s*<textarea[\s\S]*?rows=\{3\}[\s\S]*?value=\{editingShot\.actionEmotion\}/);
  assert.match(workspace, /<label>\s*镜头语言\s*<textarea[\s\S]*?rows=\{3\}[\s\S]*?value=\{editingShot\.camera\}/);
  assert.match(workspace, /<label>\s*声音提示\s*<textarea[\s\S]*?rows=\{3\}[\s\S]*?value=\{editingShot\.sound\}/);
  assert.match(workspace, /<label>\s*避免\s*<textarea[\s\S]*?rows=\{3\}[\s\S]*?value=\{editingShot\.negativePrompt\}/);
  assert.match(workspace, /lastSavedShotId === shot\.id \? \s*\(\s*<span className="video-shot-save-status" role="status">\s*已保存\s*<\/span>\s*\) : null/);
  assert.match(workspace, /<div className="video-shot-header-copy">\s*<h3>\{shot\.title\}<\/h3>\s*<p>\{shot\.durationSec\} 秒<\/p>/);
  assert.match(css, /\.video-shot-header-copy\{display:flex;align-items:center;gap:10px/);
  assert.match(css, /@media\(min-width:851px\)\{\.video-stage-section \.video-shot-prompt\{padding-left:50px/);
  assert.match(css, /\.video-shot-prompt>p:last-child\{width:100%;max-width:none;padding-right:24px;box-sizing:border-box\}/);
  assert.match(css, /#stage-storyboard[\s\S]*?\.video-stage-section \.video-shot-card>header\{grid-column:1\/-1;grid-row:1;padding:12px 24px\}/);
  assert.match(css, /@media\(max-width:850px\)\{#stage-storyboard[\s\S]*?\.video-shot-prompt\{grid-row:auto;padding:16px var\(--video-storyboard-edge\) 16px calc\(var\(--video-storyboard-edge\) \+ 26px\)/);
  assert.match(workspace, /setShotDraft\(\(current\) =>[\s\S]*?prompt: event\.target\.value,[\s\S]*?: current,/);
  assert.match(workspace, /\{dialogError \? \s*\(\s*<p className="video-form-error" role="alert">\s*\{dialogError\}\s*<\/p>\s*\) : null\}/);
  assert.match(workspace, /import CloseButton from "@\/app\/components\/close-button"/);
  assert.match(workspace, /<CloseButton aria-label="关闭编辑弹框" className="video-dialog-close"/);
  assert.match(css, /\.video-dialog-surface\{height:var\(--dialog-max-height\);/);
  assert.match(css, /\.video-dialog-surface \.video-shot-dialog\{[^}]*display:flex;[^}]*min-height:100%;[^}]*flex-direction:column/);
  assert.match(css, /\.video-dialog-surface \.video-shot-dialog \.video-form-actions\{[^}]*position:sticky;[^}]*bottom:calc\(var\(--dialog-surface-padding\) \* -1\);[^}]*display:flex;[^}]*justify-content:flex-end/);
  assert.match(css, /\.video-dialog-surface \.video-shot-dialog \.video-form-actions button:last-child\{[^}]*background:var\(--action-bg\)/);
  assert.match(css, /\.video-dialog-surface \.video-shot-dialog \.video-form-actions button:last-child:hover:not\(:disabled\)\{[^}]*background:var\(--action-bg-hover\)/);
  assert.match(css, /\.video-dialog-close\{[^}]*width:var\(--button-height\);[^}]*height:var\(--button-height\)!important;[^}]*border-radius:50%!important/);
  assert.match(css, /@media\(max-width:560px\)\{\.video-dialog-surface\{height:auto;margin-top:0\}/);
  assert.match(workspace, /className=\{`video-dialog-surface\$\{dialog\.kind === "frame-upload" \|\| dialog\.kind === "output-upload" \? " video-upload-dialog-surface" : ""\}`\}/);
  assert.match(workspace, /const returnTarget = returnFocusRef\.current;[\s\S]*?requestAnimationFrame\(\(\) => \{[\s\S]*?returnTarget\?\.isConnected[\s\S]*?returnTarget\.focus\(\{ preventScroll: true \}\)/);
  assert.match(workspace, /<MultiImageDropzone disabled=\{frameActionSaving\} files=\{frameUploads\} onFilesChange=\{selectFrameUploads\}/);
  assert.match(css, /\.video-dialog-surface\.video-upload-dialog-surface\{height:auto;/);
  assert.match(css, /\.video-dialog-surface\.video-upload-dialog-surface \.video-frame-upload-dialog\{[^}]*display:grid;[^}]*min-height:0;[^}]*gap:16px/);
  assert.match(css, /\.video-dialog-surface\.video-upload-dialog-surface \.video-frame-upload-dropzone\{[^}]*min-height:194px;[^}]*gap:7px;[^}]*border-radius:9px;[^}]*padding:24px!important/);
  assert.match(css, /\.video-dialog-surface\.video-upload-dialog-surface \.video-frame-upload-dialog \.video-form-actions\{[^}]*position:static;[^}]*grid-template-columns:1fr 1fr/);
});
