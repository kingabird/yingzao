import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildDirectMuxArgs, buildFfmpegRunnerInvocation, buildHlsRemuxArgs, parseHlsPlaylist, rewriteHlsMediaPlaylist, stageHlsMedia } from "./ffmpeg-media";

test("HLS parser exposes master variants and media resources", () => {
  const master = parseHlsPlaylist(`#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=1280x720\n720/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=1920x1080\n1080/index.m3u8\n`, "https://cdn.test/master.m3u8");
  assert.equal(master.type, "master");
  assert.equal(master.variants[1].height, 1080);

  const media = parseHlsPlaylist(`#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="keys/key.bin"\n#EXTINF:4,\nsegments/one.ts\n#EXTINF:4,\nsegments/two.ts\n`, "https://cdn.test/720/index.m3u8");
  assert.equal(media.type, "media");
  assert.deepEqual(media.resources.map((item) => item.url), [
    "https://cdn.test/720/keys/key.bin",
    "https://cdn.test/720/segments/one.ts",
    "https://cdn.test/720/segments/two.ts",
  ]);
});

test("HLS rewrite and FFmpeg args contain local paths only", () => {
  const playlist = `#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="https://cdn.test/key"\n#EXTINF:4,\nhttps://cdn.test/one.ts\n`;
  const rewritten = rewriteHlsMediaPlaylist(playlist, new Map([
    ["https://cdn.test/key", "resource-0.bin"],
    ["https://cdn.test/one.ts", "resource-1.ts"],
  ]));
  assert.doesNotMatch(rewritten, /https:/);
  assert.match(rewritten, /resource-1\.ts/);

  const args = buildHlsRemuxArgs("/tmp/task/local.m3u8", "/tmp/task/output.mp4");
  assert.ok(args.includes("-nostdin"));
  assert.ok(args.includes("copy"));
  assert.equal(args.includes("http,https,tcp,tls"), false);
  assert.equal(args.at(-1), "/tmp/task/output.mp4");

  const paired = buildHlsRemuxArgs("/tmp/task/video/local.m3u8", "/tmp/task/output.mp4.pending", "/tmp/task/audio/local.m3u8");
  assert.deepEqual(paired.filter((item) => item === "-i"), ["-i", "-i"]);
  assert.ok(paired.includes("0:v:0"));
  assert.ok(paired.includes("1:a:0?"));
  assert.deepEqual(paired.slice(-3), ["-f", "mp4", "/tmp/task/output.mp4.pending"]);
  assert.equal(paired.some((item) => /^https?:/.test(item)), false);
});

test("direct YouTube video and audio are muxed from staged local files", () => {
  const args = buildDirectMuxArgs("/tmp/task/video.bin", "/tmp/task/audio.bin", "/tmp/task/output.mp4.pending");
  assert.deepEqual(args.filter((item) => item === "-i"), ["-i", "-i"]);
  assert.ok(args.includes("0:v:0"));
  assert.ok(args.includes("1:a:0"));
  assert.ok(args.includes("copy"));
  assert.ok(args.includes("aac"));
  assert.deepEqual(args.slice(-3), ["-f", "mp4", "/tmp/task/output.mp4.pending"]);
  assert.equal(args.some((item) => /^https?:/.test(item)), false);
});

test("HLS parser rejects unsupported encryption", () => {
  assert.throws(() => parseHlsPlaylist(`#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="key"\nsegment.ts\n`, "https://cdn.test/a.m3u8"), /加密/);
});

test("HLS stages and rewrites fragmented MP4 initialization maps", () => {
  const source = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-MAP:URI="/amplify_video/42/vid/avc1/0/0/720x1280/init.mp4"
#EXTINF:3,
segment-0.m4s
`;
  const parsed = parseHlsPlaylist(source, "https://video.twimg.com/amplify_video/42/pl/video.m3u8");
  assert.equal(parsed.type, "media");
  assert.deepEqual(parsed.resources.map((item) => item.type), ["map", "segment"]);

  const rewritten = rewriteHlsMediaPlaylist(source, new Map([
    ["https://video.twimg.com/amplify_video/42/vid/avc1/0/0/720x1280/init.mp4", "resource-0.mp4"],
    ["https://video.twimg.com/amplify_video/42/pl/segment-0.m4s", "resource-1.m4s"],
  ]), "https://video.twimg.com/amplify_video/42/pl/video.m3u8");
  assert.match(rewritten, /#EXT-X-MAP:URI="resource-0\.mp4"/);
  assert.match(rewritten, /resource-1\.m4s/);
  assert.doesNotMatch(rewritten, /video\.twimg\.com/);
});

test("HLS staging retries transient network resets for playlists and resources", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-hls-retry-"));
  const sourceUrl = "https://cdn.test/video/index.m3u8";
  let playlistAttempts = 0;
  try {
    const result = await stageHlsMedia({
      sourceUrl,
      taskDirectory: root,
      retryDelayMs: 0,
      validateUrl: async (url) => new URL(url),
      fetchImpl: async (input) => {
        const url = String(input);
        if (url === sourceUrl) {
          playlistAttempts += 1;
          if (playlistAttempts < 3) throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
          return new Response("#EXTM3U\n#EXTINF:4,\nsegment.ts\n");
        }
        return new Response(new Uint8Array([1, 2, 3, 4]));
      },
    });
    assert.equal(playlistAttempts, 3);
    assert.equal(result.byteSize, 4);
    assert.match(await readFile(result.localPlaylist, "utf8"), /resource-0\.ts/);
    assert.deepEqual([...await readFile(join(root, "resource-0.ts"))], [1, 2, 3, 4]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("FFmpeg uses a fixed Node runner so Next does not trace a dynamic executable", () => {
  const invocation = buildFfmpegRunnerInvocation("/opt/homebrew/bin/ffmpeg", ["-version"], "/app/scripts/ffmpeg-runner.mjs");
  assert.equal(invocation.executable, process.execPath);
  assert.deepEqual(invocation.args, ["/app/scripts/ffmpeg-runner.mjs", "/opt/homebrew/bin/ffmpeg", "-version"]);
});
