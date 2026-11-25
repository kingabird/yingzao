import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, scryptSync } from "node:crypto";

const workspace = process.cwd();
let serverProcess;
let temporaryDirectory;

const fixtureLibrary = {
  prompts: [
    {
      id: "home-runtime-fixture",
      title: "首页运行验证夹具",
      category: "验证",
      tags: ["fixture"],
      status: "draft",
      mediaType: "image",
      model: "fixture",
      parameters: { aspectRatio: "1:1", style: "测试" },
      generation: { kind: "image", mode: "text-to-image", settings: { referenceAssetIds: [] } },
      positive: "isolated runtime fixture",
      negative: "",
      source: "运行验证",
      note: "不读取真实本地数据",
      example: { kind: "gradient", theme: "sky", caption: "运行验证" },
      results: [],
      projectIds: [],
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
      versions: [],
    },
  ],
};

function stopAndExit(signal) {
  serverProcess?.kill("SIGTERM");
  if (temporaryDirectory) rmSync(temporaryDirectory, { recursive: true, force: true });
  process.exit(signal === "SIGINT" ? 130 : 143);
}

process.once("SIGINT", () => stopAndExit("SIGINT"));
process.once("SIGTERM", () => stopAndExit("SIGTERM"));

async function availablePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const address = probe.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function waitForServer(url, logs) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (serverProcess.exitCode !== null) throw new Error(`Next server exited early.\n${logs.join("")}`);
    try {
      const response = await fetch(url);
      if (response.ok) return response.text();
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for Next server.\n${logs.join("")}`);
}

const prerenderManifestPath = join(workspace, ".next", "prerender-manifest.json");
if (!existsSync(prerenderManifestPath)) throw new Error("Run `npm run build` before this verification.");
const prerenderManifest = JSON.parse(readFileSync(prerenderManifestPath, "utf8"));
if (Object.hasOwn(prerenderManifest.routes, "/")) throw new Error("Homepage is still classified as prerendered.");

temporaryDirectory = mkdtempSync(join(tmpdir(), "yingzao-home-runtime-"));
const promptPath = join(temporaryDirectory, "prompts.json");
const original = `${JSON.stringify(fixtureLibrary, null, 2)}\n`;
writeFileSync(promptPath, original);

const logs = [];
const port = await availablePort();
const url = `http://127.0.0.1:${port}/`;
const nextBin = join(workspace, "node_modules", "next", "dist", "bin", "next");
const fixturePassword = randomBytes(18).toString("base64url");
const fixtureSalt = randomBytes(16);
const fixtureHash = `scrypt:${fixtureSalt.toString("hex")}:${scryptSync(fixturePassword, fixtureSalt, 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }).toString("hex")}`;
serverProcess = spawn(process.execPath, [nextBin, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: workspace,
  env: { ...process.env, NODE_ENV: "production", YINGZAO_PROMPTS_PATH: promptPath, YINGZAO_AUTH_USERNAME: "fixture", YINGZAO_AUTH_PASSWORD_HASH: fixtureHash, YINGZAO_AUTH_SECRET: randomBytes(48).toString("base64url"), YINGZAO_AUTH_COOKIE_SECURE: "", YINGZAO_POSE_PUBLICATIONS_PATH: join(temporaryDirectory, "pose-publications.json"), YINGZAO_ARTICLE_PUBLICATIONS_PATH: join(temporaryDirectory, "article-publications.json"), YINGZAO_MEDIA_PATH: join(temporaryDirectory, "media") },
  stdio: ["ignore", "pipe", "pipe"],
});
serverProcess.stdout.on("data", (chunk) => logs.push(String(chunk)));
serverProcess.stderr.on("data", (chunk) => logs.push(String(chunk)));

try {
  await waitForServer(`${url}login`, logs);
  const login = await fetch(`${url}api/auth/login`, { method: "POST", headers: { origin: new URL(url).origin, "content-type": "application/json" }, body: JSON.stringify({ username: "fixture", password: fixturePassword }) });
  if (!login.ok) throw new Error("Isolated authentication failed.");
  const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
  if (!cookie) throw new Error("Isolated authentication did not issue a cookie.");
  const requestOptions = { cache: "no-store", headers: { cookie } };
  const initialHtml = await (await fetch(url, requestOptions)).text();
  const marker = `HOME_FRESHNESS_${Date.now()}`;
  if (initialHtml.includes(marker)) throw new Error("Freshness marker unexpectedly existed before the data change.");

  const changedLibrary = JSON.parse(original);
  changedLibrary.prompts[0].title = marker;
  changedLibrary.prompts[0].updatedAt = "2099-12-31T23:59:59.000Z";
  writeFileSync(promptPath, `${JSON.stringify(changedLibrary, null, 2)}\n`);

  const refreshedHtml = await (await fetch(`${url}?freshness=${Date.now()}`, requestOptions)).text();
  if (!refreshedHtml.includes(marker)) throw new Error("A later request did not read the updated prompt library.");

  // Corrupt JSON can now recover automatically; future schemas must fail safely.
  writeFileSync(promptPath, JSON.stringify({ schemaVersion: 9999, revision: 1, prompts: [] }));
  const errorHtml = await (await fetch(`${url}?source-error=${Date.now()}`, requestOptions)).text();
  if (!errorHtml.includes("提示词资料暂时无法读取")) throw new Error("A later request did not surface the current prompt-source error.");
} finally {
  serverProcess.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => serverProcess.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  rmSync(temporaryDirectory, { recursive: true, force: true });
}

console.log("Homepage is dynamic and reads isolated prompt changes and source errors on the next request.");
