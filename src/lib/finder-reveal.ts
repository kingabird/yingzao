import { spawn } from "node:child_process";

type RunCommand = (executable: string, args: string[]) => Promise<void>;

function runCommand(executable: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      if (stderr.length < 4096) stderr += chunk;
    });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      const detail = stderr.trim();
      reject(new Error(detail || (signal ? `Finder 命令被信号 ${signal} 终止` : `Finder 命令执行失败（退出码 ${code ?? "未知"}）`)));
    });
  });
}

export async function revealInFinder(
  filePath: string,
  options: { platform?: NodeJS.Platform; runCommand?: RunCommand } = {},
) {
  if ((options.platform ?? process.platform) !== "darwin") throw new Error("当前系统不支持在文件管理器中显示图片");
  const execute = options.runCommand ?? runCommand;
  await execute("/usr/bin/open", ["-R", filePath]);
}

export async function openFolderInFinder(
  folderPath: string,
  options: { platform?: NodeJS.Platform; runCommand?: RunCommand } = {},
) {
  if ((options.platform ?? process.platform) !== "darwin") throw new Error("当前系统不支持打开本地文件夹");
  const execute = options.runCommand ?? runCommand;
  await execute("/usr/bin/open", [folderPath]);
}
