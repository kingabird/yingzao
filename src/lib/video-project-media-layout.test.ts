import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  legacyVideoProjectFramePath,
  legacyVideoProjectOutputPath,
  resolveVideoProjectFramePath,
  resolveVideoProjectOutputPath,
  videoProjectFolderPath,
  videoProjectFramePath,
  videoProjectOutputPath,
} from "./video-project-media";

test("keeps each version's frames and output together below the project directory", () => {
  const root = "/tmp/yingzao-video-media";

  assert.equal(videoProjectFramePath("project-1", "frame.png", root), join(root, "video-projects", "project-1", "version-a", "frames", "frame.png"));
  assert.equal(videoProjectOutputPath("project-1", "cut.mp4", root, "version-b"), join(root, "video-projects", "project-1", "version-b", "output", "cut.mp4"));
  assert.equal(videoProjectFolderPath("project-1", root), join(root, "video-projects", "project-1"));
});

test("keeps legacy video project files readable while the layout is being migrated", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-video-media-layout-"));
  const legacyFrame = legacyVideoProjectFramePath("project-1", "frame.png", root);
  const legacyOutput = legacyVideoProjectOutputPath("project-1", "cut.mp4", root, "version-b");
  await mkdir(dirname(legacyFrame), { recursive: true });
  await mkdir(dirname(legacyOutput), { recursive: true });
  await writeFile(legacyFrame, "frame");
  await writeFile(legacyOutput, "output");

  assert.equal(await resolveVideoProjectFramePath("project-1", "frame.png", root), legacyFrame);
  assert.equal(await resolveVideoProjectOutputPath("project-1", "cut.mp4", root, "version-b"), legacyOutput);
  await access(legacyFrame);
  await access(legacyOutput);
});
