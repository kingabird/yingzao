import { initializeSampleData } from "./initialize-sample-data.mjs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import nextEnvironment from "@next/env";
const { loadEnvConfig } = nextEnvironment;
import { listenerHostname } from "../src/lib/runtime-policy.mjs";

const [command, ...args] = process.argv.slice(2);
if (command !== "dev" && command !== "start") throw new Error("只支持 dev 或 start");
// Do not let Next CLI flags bypass the shared listener policy.
if (args.some(arg => arg === "-H" || arg.startsWith("-H") || arg === "--hostname" || arg.startsWith("--hostname="))) throw new Error("请通过 YINGZAO_HOSTNAME 配置监听地址");
loadEnvConfig(process.cwd(), command === "dev");
const hostname = listenerHostname();
if (await initializeSampleData() === "initialized") console.log("已载入默认示例数据，可在各资料库中编辑或删除。");
const require = createRequire(import.meta.url);
const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), command, ...args, "--hostname", hostname], { env: process.env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => child.kill(signal));
child.once("error", error => { console.error(error.message); process.exitCode = 1; });
child.once("close", (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exit(code ?? 1); });
