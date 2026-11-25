import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { selectTestFiles } from "./test-groups.mjs";

const group = process.argv[2];
const testDirectory = join(process.cwd(), "src", "lib");
const files = selectTestFiles(await readdir(testDirectory), group).map((file) => join(testDirectory, file));

if (!files.length) throw new Error(`测试分组没有匹配文件：${group}`);

const imports = group === "dom"
  ? ["--import", join(process.cwd(), "scripts", "dom-test-register.mjs"), "--import", "tsx"]
  : ["--import", "tsx"];
const child = spawn(process.execPath, [...imports, "--test", ...files], {
  cwd: process.cwd(),
  stdio: "inherit",
});

child.once("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  process.exitCode = signal ? 1 : code ?? 1;
});
