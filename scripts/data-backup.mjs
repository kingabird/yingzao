import { createHash, randomUUID } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const exclusions = [".DS_Store", ".codex-tasks", "*.backups", "*.lock", "*.pending", "*.deleting", "*.corrupt-*"];
function excluded(name) {
  return name === ".DS_Store" || name === ".codex-tasks" || /\.(backups|lock|pending|deleting)$/.test(name) || name.includes(".corrupt-");
}
function inside(parent, child) { const path = relative(parent, child); return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !isAbsolute(path)); }

async function stamp(path) {
  const info = await lstat(path);
  return [info.ino, info.size, info.mtimeMs, info.ctimeMs].join(":");
}

async function walk(root, filter = false, prefix = "") {
  const files = [];
  for (const entry of (await readdir(join(root, prefix), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (filter && excluded(entry.name)) {
      if (entry.name.endsWith(".lock")) throw new Error(`资料正在写入，请稍后重试：${join(prefix, entry.name)}`);
      continue;
    }
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw new Error(`备份不跟随符号链接：${path}`);
    if (entry.isDirectory()) files.push(...await walk(root, filter, path));
    else if (entry.isFile()) files.push(path);
    else throw new Error(`不支持的文件类型：${path}`);
  }
  return files.sort();
}

async function fingerprint(path) {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error(`不是普通文件：${path}`);
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) { hash.update(chunk); bytes += chunk.length; }
  if (path.endsWith(".json")) JSON.parse(await readFile(path, "utf8"));
  return { bytes, sha256: hash.digest("hex") };
}

function validateManifest(value) {
  if (!value || value.format !== 1 || !Array.isArray(value.files) || value.files.length === 0) throw new Error("备份清单无效或为空");
  const seen = new Set();
  for (const file of value.files) {
    if (!file || typeof file.path !== "string" || file.path.includes("\\") || file.path.includes("\0")
      || file.path.split("/").some(part => !part || part === "." || part === "..")
      || !Number.isSafeInteger(file.bytes) || file.bytes < 0 || !/^[a-f0-9]{64}$/.test(file.sha256) || seen.has(file.path)) throw new Error("备份清单包含无效或重复的文件路径");
    seen.add(file.path);
  }
  return value;
}

async function verifyFiles(root, manifest, filter = false) {
  const expected = manifest.files.map(file => file.path).sort();
  const actual = await walk(root, filter);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("文件列表发生变化或与备份清单不一致");
  for (const file of manifest.files) {
    const current = await fingerprint(join(root, file.path));
    if (current.bytes !== file.bytes || current.sha256 !== file.sha256) throw new Error(`文件校验失败：${file.path}`);
  }
  // Catch additions, removals and active writers that appeared while hashes were being checked.
  if (JSON.stringify(await walk(root, filter)) !== JSON.stringify(expected)) throw new Error("校验期间文件列表发生变化，请重试");
  return { files: expected.length, bytes: manifest.files.reduce((sum, file) => sum + file.bytes, 0) };
}

export async function createBackup({ source, destination }) {
  source = await realpath(resolve(source));
  destination = resolve(destination);
  await mkdir(dirname(destination), { recursive: true });
  const parent = await realpath(dirname(destination));
  if (inside(source, parent)) throw new Error("备份目录必须位于源数据目录之外");
  destination = join(parent, destination.slice(destination.lastIndexOf(sep) + 1));
  // Reserve the destination exclusively; never replace an existing backup.
  await mkdir(destination);
  const pending = join(destination, `data.${randomUUID()}.pending`);
  try {
    const paths = await walk(source, true);
    if (!paths.length) throw new Error("源数据目录为空");
    const before = new Map();
    for (const path of paths) before.set(path, await stamp(join(source, path)));
    await mkdir(pending);
    const files = [];
    for (const path of paths) {
      const target = join(pending, path);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(join(source, path), target, constants.COPYFILE_EXCL);
      files.push({ path, ...await fingerprint(target) });
    }
    const manifest = { format: 1, createdAt: new Date().toISOString(), source, exclusions, files };
    // An active library can change while copying. Refuse the snapshot if any source differs.
    const summary = await verifyFiles(source, manifest, true);
    for (const path of paths) {
      if (before.get(path) !== await stamp(join(source, path))) throw new Error(`备份期间文件发生变化：${path}`);
    }
    await rename(pending, join(destination, "data"));
    await writeFile(join(destination, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    return { ok: true, destination, ...summary };
  } catch (error) {
    // No valid manifest is published for an incomplete snapshot.
    await rm(pending, { recursive: true, force: true });
    throw new Error(`备份未完成：${destination}；${error.message}`, { cause: error });
  }
}

export async function verifyBackup({ snapshot, target }) {
  snapshot = resolve(snapshot);
  if (!(await lstat(snapshot)).isDirectory() || (await lstat(snapshot)).isSymbolicLink()) throw new Error("备份必须是普通目录");
  const manifestPath = join(snapshot, "manifest.json");
  if (!(await lstat(manifestPath)).isFile() || (await lstat(manifestPath)).isSymbolicLink()) throw new Error("清单必须是普通文件");
  const manifest = validateManifest(JSON.parse(await readFile(manifestPath, "utf8")));
  const root = resolve(target || join(snapshot, "data"));
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error("数据必须是普通目录");
  const summary = await verifyFiles(root, manifest);
  return { ok: true, snapshot, ...(target ? { target: root } : {}), ...summary };
}

export async function restoreBackup({ snapshot, destination }) {
  const verified = await verifyBackup({ snapshot });
  const manifest = validateManifest(JSON.parse(await readFile(join(resolve(snapshot), "manifest.json"), "utf8")));
  destination = resolve(destination);
  await mkdir(dirname(destination), { recursive: true });
  await mkdir(destination); // EEXIST even for empty directories: no live data can be overwritten.
  try {
    for (const file of manifest.files) {
      const target = join(destination, file.path);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(join(resolve(snapshot), "data", file.path), target, constants.COPYFILE_EXCL);
    }
    await verifyFiles(destination, manifest);
    return { ...verified, destination };
  } catch (error) {
    throw new Error(`恢复未完成，副本保留于 ${destination}：${error.message}`, { cause: error });
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!["--source", "--out", "--snapshot", "--target"].includes(key) || !args[i + 1] || args[i + 1].startsWith("--")) throw new Error("参数格式：--source 数据目录 --out 新目录；或 --snapshot 备份目录 [--target 校验目录]");
    options[key.slice(2)] = args[i + 1];
  }
  let result;
  if (command === "create" && options.out) result = await createBackup({ source: options.source || "data", destination: options.out });
  else if (command === "verify" && options.snapshot) result = await verifyBackup({ snapshot: options.snapshot, target: options.target });
  else if (command === "restore" && options.snapshot && options.out) result = await restoreBackup({ snapshot: options.snapshot, destination: options.out });
  else throw new Error("用法：create --out 新备份目录；verify --snapshot 备份目录；restore --snapshot 备份目录 --out 不存在的新目录");
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
