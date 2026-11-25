// Export an allowlisted code snapshot. Never walk runtime directories or copy Git history.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
const approved = new Set(JSON.parse(await readFile("public-files.json", "utf8")).files);

const source = process.cwd();
if (existsSync(join(source, ".private-build.json"))) throw new Error("私有组合产物不能导出为公开代码");
const destination = process.argv[2] && resolve(process.argv[2]);
if (!destination || destination === source || !relative(source, destination).startsWith("..")) throw new Error("目标必须是原仓库外的全新目录");
function allowed(path) {
  if (path.split("/").some(part => ["..", ".git", "node_modules", "__pycache__", ".runtime", "data", "auth.json"].includes(part) || (part.startsWith(".env") && path !== ".env.example"))) return false;
  return approved.has(path);
}
const candidates = [...new Set(execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean))].filter(allowed).sort();
const files = [];
for (const path of candidates) {
  const full = join(source, path);
  let parent = source;
  for (const part of path.split("/")) {
    parent = join(parent, part);
    if ((await lstat(parent)).isSymbolicLink()) throw new Error(`快照不跟随符号链接：${path}`);
  }
  const info = await lstat(full);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error(`快照只接受普通文件：${path}`);
  const bytes = await readFile(full);
  files.push({ path, original: createHash("sha256").update(bytes).digest("hex"), bytes });
}
// All checks precede creating the destination. Never replace an existing copy.
await mkdir(destination);
const manifest = [];
for (const file of files) {
  const bytes = file.bytes;
  await mkdir(dirname(join(destination, file.path)), { recursive: true });
  await writeFile(join(destination, file.path), bytes, { flag: "wx" });
  manifest.push({ path: file.path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
}
// Detect source edits made concurrently with the export, without changing their files.
for (const file of files) {
  const hash = createHash("sha256").update(await readFile(join(source, file.path))).digest("hex");
  if (hash !== file.original) throw new Error(`导出期间源文件发生变化，快照未验收：${file.path}`);
}
await writeFile(join(destination, "SNAPSHOT.json"), JSON.stringify({ format: 1, files: manifest }, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ destination, files: files.length, bytes: manifest.reduce((n, file) => n + file.bytes, 0), historyCopied: false, runtimeDataCopied: false }));
