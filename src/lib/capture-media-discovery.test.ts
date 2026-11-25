import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  classifyObservedMedia,
  groupVideoCandidates,
  rankImageCandidates,
  scanPageMedia,
} from "../../extensions/yingzao-capture/media-discovery.mjs";

test("image candidates keep large unique images ordered by pixel area", () => {
  const images = rankImageCandidates([
    { url: "https://cdn.test/small.jpg", width: 599, height: 300 },
    { url: "https://cdn.test/portrait.jpg", width: 700, height: 1200 },
    { url: "https://cdn.test/large.jpg", width: 1600, height: 900 },
    { url: "https://cdn.test/large.jpg#copy", width: 1600, height: 900 },
    { url: "data:image/png;base64,abc", width: 2000, height: 2000 },
  ]);

  assert.deepEqual(images.map((item: { url: string }) => item.url), [
    "https://cdn.test/large.jpg",
    "https://cdn.test/portrait.jpg",
  ]);
});

test("injected page scanner is self-contained for chrome.scripting", () => {
  const source = scanPageMedia.toString();
  assert.match(source, /const normalizeUrl/);
  assert.match(source, /const rankImages/);
});

test("page scanner discovers a JSON-LD video when the visible player uses a blob URL", () => {
  const videoUrl = "https://sns-video-qc.xhscdn.com/stream/example.mp4?sign=temporary";
  const posterUrl = "https://sns-webpic-qc.xhscdn.com/example.webp";
  const script = {
    textContent: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: "多角度记录",
      contentUrl: videoUrl,
      thumbnailUrl: posterUrl,
      duration: "00:11",
    }),
  };
  const blobVideo = {
    currentSrc: "blob:https://www.xiaohongshu.com/player",
    src: "blob:https://www.xiaohongshu.com/player",
    poster: "",
    videoWidth: 720,
    videoHeight: 960,
    getClientRects: () => [{}],
    querySelectorAll: () => [],
  };
  const document = {
    images: [],
    querySelectorAll(selector: string) {
      if (selector === "video") return [blobVideo];
      if (selector === 'script[type="application/ld+json"]') return [script];
      if (selector === "body *") return [];
      return [];
    },
  };

  const result = vm.runInNewContext(`(${scanPageMedia.toString()})()`, {
    __name: (value: unknown) => value,
    URL,
    document,
    getComputedStyle: () => ({ backgroundImage: "none" }),
    window: { location: { href: "https://www.xiaohongshu.com/explore/note" } },
  }) as { videos: Array<{ url: string; kind: string; posterUrl: string }> };

  assert.deepEqual(JSON.parse(JSON.stringify(result.videos)), [{
    url: videoUrl,
    kind: "direct",
    width: 0,
    height: 0,
    posterUrl,
  }]);
});

test("page scanner discovers YouTube progressive MP4 from embedded player data", () => {
  const sourceUrl = "https://rr2.googlevideo.com/videoplayback?expire=1&signature=valid";
  const posterUrl = "https://i.ytimg.com/vi/video-42/hqdefault.jpg";
  const playerResponse = {
    videoDetails: { videoId: "video-42", thumbnail: { thumbnails: [{ url: posterUrl }] } },
    streamingData: {
      formats: [{
        itag: 18,
        url: sourceUrl,
        mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
        width: 640,
        height: 360,
        bitrate: 500000,
        approxDurationMs: "19000",
        audioQuality: "AUDIO_QUALITY_LOW",
      }],
      adaptiveFormats: [{ itag: 137, mimeType: 'video/mp4; codecs="avc1.640028"', width: 1920, height: 1080 }],
    },
  };
  const document = {
    images: [],
    querySelectorAll(selector: string) {
      if (selector === "video") return [];
      if (selector === 'script[type="application/ld+json"]') return [];
      if (selector === "script") return [{ textContent: `var ytInitialPlayerResponse = ${JSON.stringify(playerResponse)};` }];
      if (selector === "body *") return [];
      return [];
    },
  };

  const result = vm.runInNewContext(`(${scanPageMedia.toString()})()`, {
    __name: (value: unknown) => value,
    URL,
    document,
    getComputedStyle: () => ({ backgroundImage: "none" }),
    window: { location: { href: "https://www.youtube.com/watch?v=video-42" } },
  }) as { videos: Array<Record<string, unknown>> };

  assert.deepEqual(JSON.parse(JSON.stringify(result.videos)), [{
    url: sourceUrl,
    kind: "direct",
    mediaRole: "video",
    groupKey: "youtube:video-42",
    width: 640,
    height: 360,
    bitrate: 500000,
    durationSec: 19,
    posterUrl,
    container: "mp4",
    hasAudio: true,
  }]);
});

test("image discovery keeps enough ranked items for popup pagination", () => {
  const images = Array.from({ length: 7 }, (_, index) => ({
    url: `https://cdn.test/${index}.jpg`,
    width: 700 + index,
    height: 700 + index,
  }));
  assert.equal(rankImageCandidates(images).length, 7);
  assert.equal(rankImageCandidates(images)[0].url, "https://cdn.test/6.jpg");
});

test("video candidates group variants and default to three logical videos", () => {
  const videos = groupVideoCandidates([
    { url: "https://cdn.test/hero-720.mp4", kind: "direct", groupKey: "hero", width: 1280, height: 720 },
    { url: "https://cdn.test/hero-1080.mp4", kind: "direct", groupKey: "hero", width: 1920, height: 1080 },
    { url: "https://cdn.test/second.m3u8", kind: "hls", groupKey: "second" },
    { url: "https://cdn.test/third.webm", kind: "direct", groupKey: "third" },
    { url: "https://cdn.test/fourth.mp4", kind: "direct", groupKey: "fourth" },
  ]);

  assert.equal(videos.length, 3);
  assert.equal(videos[0].variants[0].height, 1080);
  assert.deepEqual(videos.map((item: { key: string }) => item.key), ["hero", "second", "third"]);
});

test("observed requests classify only supported public media URLs", () => {
  assert.equal(classifyObservedMedia({ url: "https://cdn.test/master.m3u8?token=1", type: "xmlhttprequest", tabId: 3 })?.kind, "hls");
  assert.equal(classifyObservedMedia({ url: "https://cdn.test/clip.mp4", type: "media", tabId: 3 })?.kind, "direct");
  assert.equal(classifyObservedMedia({ url: "blob:https://source.test/id", type: "media", tabId: 3 }), undefined);
  assert.equal(classifyObservedMedia({ url: "https://cdn.test/page.html", type: "main_frame", tabId: 3 }), undefined);
});

test("YouTube playback requests expose paired video qualities with their audio stream", () => {
  const pageUrl = "https://www.youtube.com/watch?v=video-42";
  const videoUrl = "https://rr1---sn.test.googlevideo.com/videoplayback?mime=video%2Fmp4&itag=137&bitrate=4200000&dur=12.5";
  const audioUrl = "https://rr1---sn.test.googlevideo.com/videoplayback?mime=audio%2Fmp4&itag=140&bitrate=128000&dur=12.5";
  const video = classifyObservedMedia({ url: videoUrl, type: "xmlhttprequest", tabId: 7, documentUrl: pageUrl });
  const audio = classifyObservedMedia({ url: audioUrl, type: "media", tabId: 7, documentUrl: pageUrl });

  assert.deepEqual(video, {
    url: videoUrl,
    kind: "direct",
    mediaRole: "video",
    groupKey: "youtube:video-42",
    width: 1920,
    height: 1080,
    bitrate: 4200000,
    durationSec: 12.5,
    container: "mp4",
    tabId: 7,
    observedAt: video?.observedAt,
  });
  assert.equal(audio?.mediaRole, "audio");

  const groups = groupVideoCandidates([audio, video]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].variants[0].audioSourceUrl, audioUrl);
  assert.deepEqual([groups[0].variants[0].width, groups[0].variants[0].height], [1920, 1080]);
});

test("HLS initialization MP4 requests are not exposed as complete videos", () => {
  assert.equal(classifyObservedMedia({
    url: "https://video.twimg.com/amplify_video/42/aud/mp4a/0/0/32000/audio-init.mp4",
    type: "xmlhttprequest",
    contentType: "video/mp4",
    tabId: 3,
  }), undefined);
  assert.equal(classifyObservedMedia({
    url: "https://video.twimg.com/amplify_video/42/vid/avc1/0/0/720x1280/video-init.mp4",
    type: "xmlhttprequest",
    contentType: "video/mp4",
    tabId: 3,
  }), undefined);
  assert.equal(classifyObservedMedia({ url: "https://cdn.test/complete.mp4", type: "media", tabId: 3 })?.kind, "direct");
});
