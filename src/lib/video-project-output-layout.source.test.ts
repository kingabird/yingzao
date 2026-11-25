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

test("project overview keeps the record on the left and adapts the output column to the project orientation", async () => {
  const [workspace, css] = await Promise.all([
    readVideoWorkspace(),
    readFile("src/app/videos/videos.css", "utf8"),
  ]);

  assert.match(workspace, /const projectCoverFrame = project\.shots\.flatMap\(\(shot\) => shot\.frames\.map\(\(frame\) => \(\{ shot, frame \}\)\)\)\[0\];/);
  assert.match(workspace, /video-project-record--\$\{project\.aspectRatio === "9:16" \? "portrait" : project\.aspectRatio === "16:9" \? "landscape" : "square"\}/);
  assert.match(workspace, /className="video-project-record-copy"/);
  assert.match(workspace, /className="video-project-record-summary"/);
  assert.match(workspace, /className="video-project-title-row"/);
  assert.match(workspace, /aria-label="编辑项目"/);
  assert.match(workspace, /aria-label="切换项目版本"/);
  assert.match(workspace, /新建版本/);
  assert.match(workspace, /设为当前采用/);
  assert.match(workspace, /className="video-project-output"/);
  assert.match(workspace, /className="video-project-output-actions"/);
  assert.match(workspace, /aria-label=\{project\.outputVideo \? "替换项目成片" : "上传项目成片"\}/);
  assert.match(workspace, /aria-label="删除项目成片"/);
  assert.match(workspace, /<ConfirmationDialog\s+confirmLabel="删除项目成片"/);
  assert.match(workspace, /const versionQuery = project\.activeVersionId \? `\?version=\$\{encodeURIComponent\(project\.activeVersionId\)\}` : "";/);
  assert.match(workspace, /uploadVideoOutput\(project\.id, outputUpload, project\.activeVersionId \|\| ""\)/);
  assert.match(workspace, /上传视频/);
  assert.match(workspace, /video-project-output-empty/);
  assert.match(workspace, /const \[outputAspectRatio, setOutputAspectRatio\] = useState<\{ identity: string; value: string \} \| null>\(null\);/);
  assert.doesNotMatch(workspace, /setOutputAspectRatio\(null\);/);
  assert.match(workspace, /project\.outputVideo \? \s*\(\s*<video\s+className="video-project-output-media"\s+controls\s+key=\{project\.outputVideo\.id\}\s+onLoadedMetadata=/);
  assert.match(workspace, /const \{ videoHeight, videoWidth \} = event\.currentTarget;\s*if \(videoWidth && videoHeight\) setOutputAspectRatio\(\{ identity: outputIdentity, value: `\$\{videoWidth\} \/ \$\{videoHeight\}` \}\);/);
  assert.match(workspace, /style=\{outputAspectRatio\?\.identity === outputIdentity \? \{ aspectRatio: outputAspectRatio\.value \} : undefined\}/);
  assert.doesNotMatch(workspace, /project\.outputVideo \? <video className=\{`video-project-output-media/);
  assert.doesNotMatch(workspace, /video-project-output-heading/);
  assert.doesNotMatch(workspace, /默认展示首张关键帧/);
  assert.match(css, /\.video-project-record--portrait\{grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\)\}/);
  assert.match(css, /\.video-project-record--landscape\{grid-template-columns:minmax\(0,1fr\) minmax\(0,2fr\)\}/);
  assert.match(css, /\.video-project-output-media--portrait\{aspect-ratio:9\/16\}/);
  assert.match(css, /\.video-project-output-media--landscape\{aspect-ratio:16\/9\}/);
  assert.match(css, /\.video-project-output-media\{object-fit:cover\}/);
  assert.match(css, /\.video-project-record-copy\{display:flex;flex-direction:column;min-width:0\}/);
  assert.match(css, /\.video-project-record-copy>dl\{margin:0;margin-top:auto;padding-top:18px\}/);
  assert.match(css, /\.video-project-title-row\{display:flex;align-items:center;gap:8px;flex-wrap:wrap\}/);
  assert.match(css, /\.video-project-version-switcher\{position:relative\}/);
  assert.match(css, /\.video-project-edit-button\{display:grid;width:var\(--button-height\);min-width:var\(--button-height\);height:var\(--button-height\)/);
  assert.match(css, /\.video-project-output-actions\{position:absolute;z-index:2;top:10px;right:10px/);
  assert.match(css, /\.video-project-output-actions\{[^}]*opacity:0;pointer-events:none/);
  assert.match(css, /\.video-project-output:hover \.video-project-output-actions,\.video-project-output:focus-within \.video-project-output-actions\{opacity:1;pointer-events:auto\}/);
  assert.match(css, /@media\(hover:none\)\{\.video-project-output-actions\{opacity:1;pointer-events:auto\}\}/);
  assert.match(css, /\.video-project-output-action\[data-tooltip\]:hover:after/);
});
