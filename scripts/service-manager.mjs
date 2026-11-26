import { initializeSampleData } from "./initialize-sample-data.mjs";
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync } from "node:fs";
import { appendFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { commandMatchesService, parseServiceRecord, SERVICE_ID } from "./service-state.mjs";
import nextEnvironment from "@next/env";
const { loadEnvConfig } = nextEnvironment;
import { listenerHostname } from "../src/lib/runtime-policy.mjs";

const managerPath = fileURLToPath(import.meta.url);
const projectRoot = resolve(dirname(managerPath), "..");
const runtimeDir = process.env.YINGZAO_RUNTIME_DIR
  ? resolve(process.env.YINGZAO_RUNTIME_DIR)
  : join(projectRoot, ".runtime");
const recordPath = join(runtimeDir, "yingzao-service.json");
const logPath = join(runtimeDir, "yingzao.log");
loadEnvConfig(projectRoot);
const hostname = listenerHostname();
const port = parsePort(process.env.YINGZAO_PORT);

function parsePort(value) {
  const parsed = Number(value || 3000);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error("YINGZAO_PORT 必须是 1–65535 之间的整数");
  }
  return parsed;
}

function sleep(milliseconds) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
}

function processIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function processCommand(pid) {
  const result = spawnSync("/bin/ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}

async function removeRecord() {
  await unlink(recordPath).catch((error) => {
    if (error?.code !== "ENOENT") throw error;
  });
}

async function readRecord() {
  try {
    const record = parseServiceRecord(await readFile(recordPath, "utf8"));
    if (!record) await removeRecord();
    return record;
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

async function writeRecord(record) {
  await mkdir(runtimeDir, { recursive: true });
  const pendingPath = `${recordPath}.pending`;
  await writeFile(pendingPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  await rename(pendingPath, recordPath);
}

async function managedState() {
  const record = await readRecord();
  if (!record) return { status: "stopped" };
  if (!processIsAlive(record.pid)) {
    await removeRecord();
    return { status: "stopped" };
  }

  const command = processCommand(record.pid);
  if (!commandMatchesService(command, managerPath)) {
    return { status: "foreign", record, command };
  }
  return { status: "running", record };
}

function portIsOpen(targetHostname, targetPort) {
  return new Promise((resolvePromise) => {
    const socket = createConnection({ host: targetHostname, port: targetPort });
    const finish = (open) => {
      socket.destroy();
      resolvePromise(open);
    };
    socket.setTimeout(300);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function startService() {
  const state = await managedState();
  if (state.status === "running") {
    console.log(`映造已经在后台运行（PID ${state.record.pid}）`);
    return;
  }
  if (state.status === "foreign") {
    throw new Error(`PID ${state.record.pid} 已被其他进程占用；未执行启动或停止操作`);
  }
  if (!existsSync(join(projectRoot, ".next", "BUILD_ID"))) {
    throw new Error("尚未生成生产构建，请先运行 npm run build");
  }
  if (await portIsOpen(hostname, port)) {
    throw new Error(`${hostname}:${port} 已被非托管进程占用，请先停止该进程`);
  }

  await mkdir(runtimeDir, { recursive: true });
  await appendFile(logPath, `\n[${new Date().toISOString()}] starting Yingzao\n`, "utf8");
  const logFd = openSync(logPath, "a");
  const host = spawn(process.execPath, [managerPath, "__host"], {
    cwd: projectRoot,
    detached: true,
    env: { ...process.env, YINGZAO_HOSTNAME: hostname, YINGZAO_PORT: String(port) },
    stdio: ["ignore", logFd, logFd],
  });
  host.unref();
  closeSync(logFd);

  await writeRecord({
    service: SERVICE_ID,
    pid: host.pid,
    hostname,
    port,
    startedAt: new Date().toISOString(),
  });

  for (let attempt = 0; attempt < 50; attempt += 1) {
    await sleep(200);
    if (!processIsAlive(host.pid)) {
      await removeRecord();
      throw new Error(`后台服务启动失败，请查看 ${logPath}`);
    }
    if (await portIsOpen(hostname, port)) {
      console.log(`映造已在后台启动：http://${hostname}:${port}（PID ${host.pid}）`);
      console.log(`日志：${logPath}`);
      return;
    }
  }

  process.kill(host.pid, "SIGTERM");
  throw new Error(`后台服务启动超时，请查看 ${logPath}`);
}

async function stopService() {
  const state = await managedState();
  if (state.status === "stopped") {
    console.log("映造后台服务未运行");
    return;
  }
  if (state.status === "foreign") {
    throw new Error(`PID ${state.record.pid} 不是映造后台服务；为避免误杀，未发送停止信号`);
  }

  process.kill(state.record.pid, "SIGTERM");
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await sleep(200);
    if (!processIsAlive(state.record.pid) && !(await portIsOpen(state.record.hostname || hostname, state.record.port))) {
      await removeRecord();
      console.log("映造后台服务已停止");
      return;
    }
  }
  throw new Error(`映造后台服务未能在 10 秒内停止（PID ${state.record.pid}）`);
}

async function showStatus() {
  const state = await managedState();
  if (state.status === "running") {
    console.log(`映造后台服务正在运行：http://${state.record.hostname || hostname}:${state.record.port}（PID ${state.record.pid}）`);
    console.log(`启动时间：${state.record.startedAt}`);
    console.log(`日志：${logPath}`);
    return;
  }
  if (state.status === "foreign") {
    console.log(`映造后台服务状态异常：PID ${state.record.pid} 已属于其他进程`);
    process.exitCode = 1;
    return;
  }
  console.log("映造后台服务未运行");
}

async function runHost() {
  if (await initializeSampleData({ root: projectRoot }) === "initialized") console.log("已载入默认示例数据，可在各资料库中编辑或删除。");
  const nextBin = join(projectRoot, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "--hostname", hostname, "--port", String(port)], {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
  });
  let stopping = false;
  const forward = (signal) => {
    if (stopping) return;
    stopping = true;
    child.kill(signal);
  };
  process.once("SIGTERM", () => forward("SIGTERM"));
  process.once("SIGINT", () => forward("SIGINT"));
  child.once("error", async (error) => {
    console.error(error);
    await removeOwnRecord();
    process.exitCode = 1;
  });
  child.once("close", async (code, signal) => {
    await removeOwnRecord();
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 1);
  });
}

async function removeOwnRecord() {
  const record = await readRecord();
  if (record?.pid === process.pid) await removeRecord();
}

async function main() {
  const action = process.argv[2];
  if (action === "__host") return runHost();
  if (action === "start") return startService();
  if (action === "stop") return stopService();
  if (action === "restart") {
    await stopService();
    return startService();
  }
  if (action === "status") return showStatus();
  throw new Error("用法：service-manager.mjs <start|stop|restart|status>");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
