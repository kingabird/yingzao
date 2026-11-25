import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("workflow state follows the stage at the reading line and preserves clicked intent", async () => {
  const navigation = await readFile("src/app/videos/video-stage-navigation.tsx", "utf8");

  assert.match(navigation, /const stageIntentRef = useRef<string \| null>\(null\)/);
  assert.match(navigation, /stageIntentRef\.current = id;[\s\S]*?setActiveStageId\(id\)/);
  assert.match(navigation, /const readingLine = 24;/);
  assert.match(navigation, /const syncActiveStage = \(\) => \{/);
  assert.match(navigation, /getBoundingClientRect\(\)\.top <= readingLine/);
  assert.match(navigation, /window\.addEventListener\("scroll", syncActiveStage, \{ passive: true \}\)/);
  assert.doesNotMatch(navigation, /new IntersectionObserver/);
  assert.match(navigation, /onClick=\{\(\) => \{ stageIntentRef\.current = stage\.id; setActiveStageId\(stage\.id\); \}\}/);
});

test("workflow navigation starts from the visible overview instead of a later pending state", async () => {
  const navigation = await readFile("src/app/videos/video-stage-navigation.tsx", "utf8");

  assert.match(navigation, /function initialActiveStageId\(stages: VideoStageNavigationItem\[\], fallback: string\)/);
  assert.match(navigation, /return stages\[0\]\?\.id \|\| fallback;/);
  assert.match(navigation, /useState\(\(\) => initialActiveStageId\(stages, currentStageId\)\)/);
});
