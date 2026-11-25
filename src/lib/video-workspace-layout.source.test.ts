import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("video workspace entry composes a controller and view without owning behavior", async () => {
  const source = await readFile("src/app/videos/video-project-workspace.tsx", "utf8");
  assert.match(source, /useVideoProjectEditor\(\{ initialProject, relatedPrompts, relatedAssets, promptOptions, assetOptions \}\)/);
  assert.match(source, /<VideoProjectWorkspaceView controller=\{controller\}/);
  assert.doesNotMatch(source, /fetch\(|useState\(|<DialogSurface/);
});

test("video workspace view composes stage and dialog boundaries", async () => {
  const source = await readFile("src/app/videos/video-project-workspace-view.tsx", "utf8");
  assert.match(source, /<ProjectOverviewStage controller=\{controller\}/);
  assert.match(source, /<StoryboardStage controller=\{controller\}/);
  assert.match(source, /<PackageReviewStages controller=\{controller\}/);
  assert.match(source, /<ProjectContextRail controller=\{controller\}/);
  assert.match(source, /<VideoProjectDialogs controller=\{controller\}/);
});

test("video editor controller delegates every mutation to the typed API module", async () => {
  const source = (
    await Promise.all([
      readFile("src/app/videos/use-video-project-editor.ts", "utf8"),
      readFile("src/app/videos/use-video-project-associations.ts", "utf8"),
      readFile("src/app/videos/use-video-project-media.ts", "utf8"),
      readFile("src/app/videos/use-video-project-versions.ts", "utf8"),
    ])
  ).join("\n");
  assert.match(source, /from "@\/lib\/video-workspace-api"/);
  assert.match(source, /saveVideoProject\(project\.id/);
  assert.match(source, /uploadVideoFrame\(project\.id/);
  assert.match(source, /uploadVideoOutput\(project\.id/);
  assert.match(source, /createVideoVersion\(project\.id/);
  assert.doesNotMatch(source, /fetch\(/);
});
