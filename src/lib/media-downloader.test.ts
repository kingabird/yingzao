import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { downloadDirectMedia, downloadMediaDescriptor } from "./media-downloader";

function response(bytes: number[], contentType: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(new Uint8Array(bytes), { status, headers: { "content-type": contentType, ...headers } });
}

test("direct downloader validates redirects and publishes supported image bytes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-direct-"));
  const destination = path.join(root, "image.jpg");
  const validated: string[] = [];
  const requested: string[] = [];
  try {
    const result = await downloadDirectMedia({
      sourceUrl: "https://source.test/image",
      destination,
      kind: "image",
      maxBytes: 1024,
      validateUrl: async (url) => { validated.push(url); return new URL(url); },
      fetchImpl: async (url) => {
        requested.push(String(url));
        return requested.length === 1
          ? response([], "text/plain", 302, { location: "https://cdn.test/image.jpg" })
          : response([0xff, 0xd8, 0xff, 0xdb, 1, 2], "image/jpeg");
      },
    });
    assert.deepEqual(validated, ["https://source.test/image", "https://cdn.test/image.jpg"]);
    assert.equal(result.mimeType, "image/jpeg");
    assert.equal(result.byteSize, 6);
    assert.deepEqual([...await readFile(destination)], [0xff, 0xd8, 0xff, 0xdb, 1, 2]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("direct downloader rejects invalid content and oversized streams without a file", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-direct-"));
  const destination = path.join(root, "file.bin");
  try {
    await assert.rejects(downloadDirectMedia({
      sourceUrl: "https://cdn.test/not-image",
      destination,
      kind: "image",
      maxBytes: 1024,
      validateUrl: async (url) => new URL(url),
      fetchImpl: async () => response([60, 104, 116, 109, 108, 62], "text/html"),
    }), /图片/);
    await assert.rejects(downloadDirectMedia({
      sourceUrl: "https://cdn.test/huge.mp4",
      destination,
      kind: "video",
      maxBytes: 4,
      validateUrl: async (url) => new URL(url),
      fetchImpl: async () => response([0, 0, 0, 24, 102, 116, 121, 112], "video/mp4"),
    }), /大小限制/);
    await assert.rejects(readFile(destination), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("direct downloader retries transient connection resets before publishing", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-direct-"));
  const destination = path.join(root, "video.mp4");
  let attempts = 0;
  try {
    const result = await downloadDirectMedia({
      sourceUrl: "https://cdn.test/video.mp4",
      destination,
      kind: "video",
      maxBytes: 1024,
      retryDelayMs: 0,
      validateUrl: async (url) => new URL(url),
      fetchImpl: async () => {
        attempts += 1;
        if (attempts < 3) throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
        return response([0, 0, 0, 24, 102, 116, 121, 112], "video/mp4");
      },
    });
    assert.equal(attempts, 3);
    assert.equal(result.mimeType, "video/mp4");
    assert.equal((await readFile(destination)).byteLength, 8);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("direct descriptor downloads separate YouTube streams before muxing", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-youtube-"));
  const destination = path.join(root, "youtube.mp4");
  const requested: string[] = [];
  try {
    const result = await downloadMediaDescriptor({
      descriptor: {
        kind: "video",
        transport: "direct",
        sourceUrl: "https://rr1.googlevideo.com/videoplayback?mime=video%2Fmp4",
        audioSourceUrl: "https://rr1.googlevideo.com/videoplayback?mime=audio%2Fmp4",
        sourcePageUrl: "https://www.youtube.com/watch?v=video-42",
        width: 1920,
        height: 1080,
        bitrate: 4_000_000,
        durationSec: 12,
        posterUrl: "",
      },
      destination,
      taskDirectory: path.join(root, "tasks"),
      directDownloader: async ({ sourceUrl, destination: staged }) => {
        requested.push(sourceUrl);
        await mkdir(path.dirname(staged), { recursive: true });
        await writeFile(staged, new Uint8Array([1]));
        return { mimeType: "video/mp4", byteSize: 1, finalUrl: sourceUrl };
      },
      directMuxer: async ({ videoPath, audioPath, destination: output }) => {
        assert.match(videoPath, /video/);
        assert.match(audioPath, /audio/);
        await writeFile(output, new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
      },
    });

    assert.deepEqual(requested, [
      "https://rr1.googlevideo.com/videoplayback?mime=video%2Fmp4",
      "https://rr1.googlevideo.com/videoplayback?mime=audio%2Fmp4",
    ]);
    assert.deepEqual(result, { mimeType: "video/mp4", byteSize: 8 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
