import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assetDestinationFilePath, createAssetJob, linkCaptureAssetsToPrompt, listAssetsForPrompt, updateAsset } from "../src/lib/assets";
import { remuxHls, stageHlsMedia } from "../src/lib/ffmpeg-media";
import { inspectHlsSources } from "../src/lib/hls-inspector";
import { downloadDirectMedia } from "../src/lib/media-downloader";

const ffmpeg = process.env.YINGZAO_FFMPEG_BIN || "ffmpeg";
const ffprobe = ffmpeg.includes(path.sep) ? path.join(path.dirname(ffmpeg), "ffprobe") : "ffprobe";

function runFfmpeg(args: string[]) {
  const result = spawnSync(ffmpeg, args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || `FFmpeg failed: ${result.status}`);
}

async function main() {
const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-media-runtime-"));
try {
  const source = path.join(root, "source");
  const files = path.join(root, "files");
  const tasks = path.join(root, "tasks");
  await Promise.all([mkdir(source), mkdir(files), mkdir(tasks)]);

  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 1, 0xff, 0xd9]);
  const imagePath = path.join(files, "fixture.jpg");
  await downloadDirectMedia({ sourceUrl: "https://fixtures.example/image.jpg", destination: imagePath, kind: "image", maxBytes: 1024, validateUrl: async (url) => new URL(url), fetchImpl: async () => new Response(jpeg, { headers: { "content-type": "image/jpeg" } }) });

  const directSource = path.join(source, "direct.mp4");
  runFfmpeg(["-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=24", "-t", "1", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-movflags", "+faststart", directSource]);
  const directBytes = await readFile(directSource);
  const directPath = path.join(files, "direct.mp4");
  await downloadDirectMedia({ sourceUrl: "https://fixtures.example/direct.mp4", destination: directPath, kind: "video", maxBytes: 10 * 1024 * 1024, validateUrl: async (url) => new URL(url), fetchImpl: async () => new Response(directBytes, { headers: { "content-type": "video/mp4" } }) });

  const hlsSource = path.join(source, "hls");
  await mkdir(hlsSource);
  runFfmpeg(["-nostdin", "-v", "error", "-i", directSource, "-c", "copy", "-f", "hls", "-hls_time", "0.5", "-hls_list_size", "0", path.join(hlsSource, "index.m3u8")]);
  const fakeFetch = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const filename = path.basename(url.pathname);
    const body = await readFile(path.join(hlsSource, filename));
    return new Response(body, { headers: { "content-type": filename.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t" } });
  };
  const hlsTask = path.join(tasks, "hls");
  const staged = await stageHlsMedia({ sourceUrl: "https://fixtures.example/index.m3u8", taskDirectory: hlsTask, validateUrl: async (url) => new URL(url), fetchImpl: fakeFetch as typeof fetch });
  const hlsPath = path.join(files, "hls.mp4");
  await remuxHls({ localPlaylist: staged.localPlaylist, destination: hlsPath, binary: ffmpeg });

  const fmp4Source = path.join(source, "hls-fmp4");
  await mkdir(fmp4Source);
  runFfmpeg(["-nostdin", "-v", "error", "-i", directSource, "-c", "copy", "-f", "hls", "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename", path.join(fmp4Source, "segment-%d.m4s"), "-hls_time", "0.5", "-hls_list_size", "0", path.join(fmp4Source, "index.m3u8")]);
  const fmp4Fetch = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const filename = path.basename(url.pathname);
    const body = await readFile(path.join(fmp4Source, filename));
    return new Response(body, { headers: { "content-type": filename.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp4" } });
  };
  const fmp4Task = path.join(tasks, "hls-fmp4");
  const stagedFmp4 = await stageHlsMedia({ sourceUrl: "https://fixtures.example/fmp4/index.m3u8", taskDirectory: fmp4Task, validateUrl: async (url) => new URL(url), fetchImpl: fmp4Fetch as typeof fetch });
  assert.match(await readFile(stagedFmp4.localPlaylist, "utf8"), /#EXT-X-MAP:URI="resource-0\.mp4"/);
  const fmp4Path = path.join(files, "hls-fmp4.mp4");
  await remuxHls({ localPlaylist: stagedFmp4.localPlaylist, destination: fmp4Path, binary: ffmpeg });

  const audioSource = path.join(source, "hls-audio");
  await mkdir(audioSource);
  runFfmpeg(["-nostdin", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=880:sample_rate=48000", "-t", "1", "-c:a", "aac", "-f", "hls", "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename", path.join(audioSource, "segment-%d.m4s"), "-hls_time", "0.5", "-hls_list_size", "0", path.join(audioSource, "index.m3u8")]);
  const audioFetch = async (input: string | URL | Request) => {
    const filename = path.basename(new URL(String(input)).pathname);
    return new Response(await readFile(path.join(audioSource, filename)), { headers: { "content-type": filename.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "audio/mp4" } });
  };
  const audioTask = path.join(tasks, "hls-audio");
  const stagedAudio = await stageHlsMedia({ sourceUrl: "https://fixtures.example/audio/index.m3u8", taskDirectory: audioTask, validateUrl: async (url) => new URL(url), fetchImpl: audioFetch as typeof fetch });
  const pairedPath = path.join(files, "hls-paired.mp4");
  const pairedTemporary = `${pairedPath}.pending`;
  await remuxHls({ localPlaylist: stagedFmp4.localPlaylist, audioPlaylist: stagedAudio.localPlaylist, destination: pairedTemporary, binary: ffmpeg });
  await rename(pairedTemporary, pairedPath);
  const probe = spawnSync(ffprobe, ["-v", "error", "-show_entries", "stream=codec_type", "-of", "json", pairedPath], { encoding: "utf8" });
  if (probe.status !== 0) throw new Error(probe.stderr || `FFprobe failed: ${probe.status}`);
  assert.deepEqual(JSON.parse(probe.stdout).streams.map((stream: { codec_type: string }) => stream.codec_type).sort(), ["audio", "video"]);

  const master = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",DEFAULT=YES,URI="audio/index.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=1700000,RESOLUTION=720x1280,CODECS="avc1.640020,mp4a.40.2",AUDIO="audio"
video/720.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=480x852,CODECS="avc1.4D401F,mp4a.40.2",AUDIO="audio"
video/480.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=340000,RESOLUTION=320x568,CODECS="avc1.4D401F,mp4a.40.2",AUDIO="audio"
video/320.m3u8
`;
  const inspected = await inspectHlsSources(["https://fixtures.example/amplify_video/42/master.m3u8"], {
    validateUrl: async (url) => new URL(url),
    fetchImpl: async () => new Response(master),
  });
  assert.deepEqual(inspected[0].variants.map((variant) => [variant.width, variant.height]), [[720, 1280], [480, 852], [320, 568]]);
  assert.equal(inspected[0].variants[0].audioSourceUrl, "https://fixtures.example/amplify_video/42/audio/index.m3u8");

  const created = await createAssetJob("capture-fixture", { kind: "image", sourceUrl: "https://fixtures.example/image.jpg", sourcePageUrl: "https://fixtures.example/page", width: 1200, height: 800 }, undefined, root);
  const sourceAssetPath = assetDestinationFilePath({ ...created.asset, localFileName: `${created.asset.id}.jpg` }, root);
  await mkdir(path.dirname(sourceAssetPath), { recursive: true });
  await writeFile(sourceAssetPath, jpeg);
  await updateAsset(created.asset.id, { status: "ready", localFileName: `${created.asset.id}.jpg`, mimeType: "image/jpeg", byteSize: jpeg.byteLength }, root);
  assert.equal(await linkCaptureAssetsToPrompt("capture-fixture", "prompt-fixture", root), 1);
  assert.equal((await listAssetsForPrompt("prompt-fixture", root)).length, 1);
  assert.ok((await stat(imagePath)).size > 0);
  assert.ok((await stat(directPath)).size > 0);
  assert.ok((await stat(hlsPath)).size > 0);
  assert.ok((await stat(fmp4Path)).size > 0);
  assert.ok((await stat(pairedPath)).size > 0);
  await Promise.all([rm(hlsTask, { recursive: true }), rm(fmp4Task, { recursive: true }), rm(audioTask, { recursive: true })]);
  assert.deepEqual(await readdir(tasks), []);
  process.stdout.write("Verified isolated image, direct video, X-shaped HLS variants, fMP4 maps, audio pairing, cleanup, and prompt linkage.\n");
} finally {
  await rm(root, { recursive: true, force: true });
}
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
