import assert from "node:assert/strict";
import { readFile, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GET } from "../app/fashion-studio-guide/[[...asset]]/route";
import { fashionStudioGuideContentType, resolveFashionStudioGuideAsset } from "./fashion-studio-guide";

test("fashion studio guide asset paths stay inside the configured guide root", () => {
  assert.equal(resolveFashionStudioGuideAsset(undefined, "/tmp/fashion-guide"), "/tmp/fashion-guide/index.html");
  assert.equal(
    resolveFashionStudioGuideAsset(["assets", "cover.png"], "/tmp/fashion-guide"),
    "/tmp/fashion-guide/assets/cover.png",
  );
  assert.throws(() => resolveFashionStudioGuideAsset(["..", "secret.txt"], "/tmp/fashion-guide"));
  assert.throws(() => resolveFashionStudioGuideAsset(["assets\\cover.png"], "/tmp/fashion-guide"));
});

test("fashion studio guide assets use explicit response content types", () => {
  assert.equal(fashionStudioGuideContentType("index.html"), "text/html; charset=utf-8");
  assert.equal(fashionStudioGuideContentType("styles.css"), "text/css; charset=utf-8");
  assert.equal(fashionStudioGuideContentType("assets/cover.png"), "image/png");
  assert.equal(fashionStudioGuideContentType("unknown.bin"), "application/octet-stream");
});

test("fashion studio guide route serves the standalone page and its cover", async () => {
  const directory = await mkdtemp(join(tmpdir(), "yingzao-guide-fixture-"));
  const previous = process.env.YINGZAO_FASHION_STUDIO_GUIDE_DIR;
  process.env.YINGZAO_FASHION_STUDIO_GUIDE_DIR = directory;
  try {
    await mkdir(join(directory, "assets"));
    await writeFile(join(directory, "index.html"), "<title>时尚棚拍现场手册</title>");
    await writeFile(join(directory, "assets", "cover.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aC2kAAAAASUVORK5CYII=", "base64"));
  const page = await GET(new Request("http://localhost/fashion-studio-guide/"), { params: Promise.resolve({}) });
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8");
  assert.match(await page.text(), /<title>时尚棚拍现场手册<\/title>/);

  const cover = await GET(new Request("http://localhost/fashion-studio-guide/assets/cover.png"), {
    params: Promise.resolve({ asset: ["assets", "cover.png"] }),
  });
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get("content-type"), "image/png");
  await cover.body?.cancel();
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_FASHION_STUDIO_GUIDE_DIR; else process.env.YINGZAO_FASHION_STUDIO_GUIDE_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("home workspace exposes the fashion studio guide as an accessible new-tab reference", async () => {
  const [home, css] = await Promise.all([
    readFile("src/app/page.tsx", "utf8"),
    readFile("src/app/home.css", "utf8"),
  ]);

  assert.match(home, /className="home-section home-guide-section"/);
  assert.match(home, /className="home-guide-link" href="\/fashion-studio-guide\/index\.html" target="_blank"/);
  assert.match(home, /时尚棚拍现场手册/);
  assert.match(home, /20 套穿搭 · 20 个动作 · 6 组道具/);
  assert.match(home, /在新窗口打开/);
  assert.match(css, /\.home-guide-link\s*\{/);
  assert.match(css, /\.home-guide-link:focus-visible/);
});
