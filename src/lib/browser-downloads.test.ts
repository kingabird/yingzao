import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { browserDownloadFilePath, createBrowserDownloadJob, getBrowserDownloadJob } from "./browser-downloads";

test("browser video download is staged without creating a capture or project asset", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-browser-download-"));
  try {
    const { job, task } = await createBrowserDownloadJob({
      kind: "video",
      transport: "direct",
      sourceUrl: "https://1.1.1.1/video.mp4",
      sourcePageUrl: "https://1.1.1.1/post",
    }, root, async ({ destination }) => {
      await writeFile(destination, new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
      return { mimeType: "video/mp4", byteSize: 8, finalUrl: "https://1.1.1.1/video.mp4" };
    });
    await task;

    const stored = await getBrowserDownloadJob(job.id, root);
    assert.equal(stored?.status, "ready");
    assert.equal(stored?.mimeType, "video/mp4");
    assert.match(stored?.fileName || "", /^映造视频-.*\.mp4$/);
    assert.equal("captureId" in (stored || {}), false);
    assert.equal("promptId" in (stored || {}), false);
    assert.equal((await readFile(browserDownloadFilePath(stored!, root))).byteLength, 8);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("browser download rejects non-video descriptors", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-browser-download-"));
  try {
    await assert.rejects(createBrowserDownloadJob({ kind: "image", sourceUrl: "https://1.1.1.1/image.jpg" }, root), /只能下载视频/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
