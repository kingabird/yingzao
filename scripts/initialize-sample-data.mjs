import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";

async function exists(path) {
  try { await lstat(path); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

// Only a new installation gets examples. Even an empty existing data directory
// is intentional: never merge, overwrite, or resurrect deleted user records.
export async function initializeSampleData({ root = process.cwd(), env = process.env } = {}) {
  if (env.YINGZAO_SAMPLE_DATA === "0") return "disabled";
  if (Object.entries(env).some(([key, value]) => /^YINGZAO_.*_PATH$/.test(key) && value?.trim())) return "custom-storage";
  const target = join(root, "data");
  if (await exists(target)) return "existing-data";
  const bundle = join(root, "examples", "default-data");
  const manifest = JSON.parse(await readFile(join(bundle, "manifest.json"), "utf8"));
  if (manifest.format !== 1 || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error("默认示例清单无效");
  const runtime = join(root, ".runtime");
  await mkdir(runtime, { recursive: true });
  const staging = await mkdtemp(join(runtime, "sample-data-"));
  try {
    for (const entry of manifest.files) {
      const path = entry.path;
      if (typeof path !== "string" || isAbsolute(path) || path.includes("\\") || path.split("/").some(part => !part || part === "." || part === "..")) throw new Error("默认示例路径无效");
      const bytes = await readFile(join(bundle, "data", path));
      if (bytes.length !== entry.byteSize || createHash("sha256").update(bytes).digest("hex") !== entry.sha256) throw new Error(`默认示例校验失败：${path}`);
      const destination = join(staging, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, bytes, { flag: "wx" });
    }
    if (await exists(target)) return "existing-data";
    // Publish the complete tree at once; concurrent starters see either no data
    // or a complete library. A failed copy never exposes a partial installation.
    try { await rename(staging, target); }
    catch (error) {
      if (["EEXIST", "ENOTEMPTY"].includes(error.code) && await exists(target)) return "existing-data";
      throw error;
    }
    return "initialized";
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
