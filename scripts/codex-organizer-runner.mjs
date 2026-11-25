import { spawn } from "node:child_process";

const [, , binary, ...args] = process.argv;

if (!binary) {
  process.stderr.write("Missing Codex CLI path\n");
  process.exit(64);
}

const child = spawn(binary, args, {
  cwd: process.cwd(),
  env: process.env,
  shell: false,
  stdio: ["pipe", "pipe", "pipe"],
});

process.stdin.pipe(child.stdin);
child.stdout.pipe(process.stdout);
child.stderr.pipe(process.stderr);

const forward = (signal) => child.kill(signal);
process.once("SIGTERM", () => forward("SIGTERM"));
process.once("SIGINT", () => forward("SIGINT"));

child.once("error", (error) => {
  process.stderr.write(`${error.code === "ENOENT" ? "CODEX_CLI_NOT_FOUND " : ""}${error.message}\n`);
  process.exit(error.code === "ENOENT" ? 127 : 1);
});
child.once("close", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
