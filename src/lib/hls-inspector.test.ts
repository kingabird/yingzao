import assert from "node:assert/strict";
import test from "node:test";
import { HlsInspectionError, inspectHlsSources } from "./hls-inspector";

const manifests = new Map<string, string>([
  ["https://video.twimg.com/amplify_video/42/pl/video-720.m3u8", `#EXTM3U\n#EXT-X-MAP:URI="/amplify_video/42/vid/avc1/0/0/720x1280/init.mp4"\n#EXTINF:3,\nsegment.m4s\n`],
  ["https://video.twimg.com/amplify_video/42/pl/video-480.m3u8", `#EXTM3U\n#EXT-X-MAP:URI="/amplify_video/42/vid/avc1/0/0/480x852/init.mp4"\n#EXTINF:3,\nsegment.m4s\n`],
  ["https://video.twimg.com/amplify_video/42/pl/mp4a/32000/audio.m3u8", `#EXTM3U\n#EXT-X-MAP:URI="/amplify_video/42/aud/mp4a/32000/init.mp4"\n#EXTINF:3,\naudio.m4s\n`],
  ["https://cdn.test/master.m3u8", `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="main",DEFAULT=YES,URI="audio.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=720x1280,CODECS="avc1.64001f,mp4a.40.2",AUDIO="audio"
720.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=480x852,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="audio"
480.m3u8
`],
]);

const fixtureFetch: typeof fetch = async (input) => {
  const url = String(input);
  const text = manifests.get(url);
  return text === undefined ? new Response("missing", { status: 404 }) : new Response(text, { status: 200 });
};

test("inspection groups X variants and pairs but hides mp4a audio", async () => {
  const groups = await inspectHlsSources([
    "https://video.twimg.com/amplify_video/42/pl/video-720.m3u8",
    "https://video.twimg.com/amplify_video/42/pl/video-480.m3u8",
    "https://video.twimg.com/amplify_video/42/pl/mp4a/32000/audio.m3u8",
  ], { fetchImpl: fixtureFetch, validateUrl: async () => {}, posterUrl: "https://pbs.twimg.com/poster.jpg" });
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].variants.map((item) => [item.width, item.height]), [[720, 1280], [480, 852]]);
  assert.equal(groups[0].variants[0].audioSourceUrl, "https://video.twimg.com/amplify_video/42/pl/mp4a/32000/audio.m3u8");
  assert.equal(groups[0].posterUrl, "https://pbs.twimg.com/poster.jpg");
});

test("inspection expands a generic master and pairs its default audio rendition", async () => {
  const groups = await inspectHlsSources(["https://cdn.test/master.m3u8", "https://cdn.test/master.m3u8"], {
    fetchImpl: fixtureFetch,
    validateUrl: async () => {},
  });
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].variants.map((item) => item.height), [1280, 852]);
  assert.equal(groups[0].variants[0].audioSourceUrl, "https://cdn.test/audio.m3u8");
  assert.match(groups[0].variants[0].codecs, /avc1/);
});

test("inspection suppresses all-audio input", async () => {
  const groups = await inspectHlsSources(["https://video.twimg.com/amplify_video/42/pl/mp4a/32000/audio.m3u8"], {
    fetchImpl: fixtureFetch,
    validateUrl: async () => {},
  });
  assert.deepEqual(groups, []);
});

test("inspection rejects more than twenty URLs and oversized manifests", async () => {
  await assert.rejects(() => inspectHlsSources(Array.from({ length: 21 }, (_, index) => `https://cdn.test/${index}.m3u8`)), /20/);
  const fetchImpl: typeof fetch = async () => new Response(`#EXTM3U\n${"x".repeat(2 * 1024 * 1024)}`);
  await assert.rejects(() => inspectHlsSources(["https://cdn.test/huge.m3u8"], { fetchImpl, validateUrl: async () => {} }), /2 MiB/);
});

test("inspection validates every redirect target", async () => {
  const validated: string[] = [];
  const fetchImpl: typeof fetch = async (input) => String(input).endsWith("start.m3u8")
    ? new Response(null, { status: 302, headers: { location: "https://cdn.test/master.m3u8" } })
    : fixtureFetch(input);
  await inspectHlsSources(["https://cdn.test/start.m3u8"], { fetchImpl, validateUrl: async (url) => { validated.push(url); } });
  assert.deepEqual(validated, ["https://cdn.test/start.m3u8", "https://cdn.test/master.m3u8"]);
});

test("inspection reports malformed manifests", async () => {
  await assert.rejects(() => inspectHlsSources(["https://cdn.test/bad.m3u8"], {
    fetchImpl: async () => new Response("not hls"), validateUrl: async () => {},
  }), HlsInspectionError);
});
