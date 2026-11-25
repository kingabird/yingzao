import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { createPasswordHash } from "../src/lib/auth.ts";

const root = process.cwd();
const envPath = join(root, ".env.local");
const initialPath = join(root, ".runtime", "initial-login.txt");
const original = await readFile(envPath, "utf8").catch((error) => { if (error.code === "ENOENT") return ""; throw error; });
if (/^YINGZAO_AUTH_(?:USERNAME|PASSWORD_HASH|SECRET)=.+/m.test(original) && !process.argv.includes("--reset")) {
  throw new Error("登录配置已存在；需要更换密码时使用 npm run auth:setup -- --reset");
}
const username = process.argv.find((arg) => arg.startsWith("--username="))?.slice("--username=".length) || "admin";
if (!/^[a-zA-Z0-9_-]{1,64}$/.test(username)) throw new Error("账号只支持 1–64 位字母、数字、下划线或连字符");
let password;
if (process.argv.includes("--password-stdin")) {
  // Passwords never appear in shell arguments or logs.
  const input = createInterface({ input: process.stdin, terminal: false });
  for await (const line of input) { password = line; input.close(); break; }
  if (!password) throw new Error("请通过标准输入提供密码");
} else password = randomBytes(18).toString("base64url");
const values = { YINGZAO_AUTH_USERNAME: username, YINGZAO_AUTH_PASSWORD_HASH: await createPasswordHash(password), YINGZAO_AUTH_SECRET: randomBytes(48).toString("base64url") };
let updated = original;
for (const [name, value] of Object.entries(values)) {
  const pattern = new RegExp(`^${name}=.*$`, "m");
  updated = pattern.test(updated) ? updated.replace(pattern, `${name}=${value}`) : `${updated.trimEnd()}\n${name}=${value}\n`;
}
await mkdir(join(root, ".runtime"), { recursive: true });
// Prepare the recovery note first so an interrupted setup cannot hide the password.
await writeFile(initialPath, `映造登录\n账号：${username}\n密码：${password}\n\n此文件包含初始密码，请保存在密码管理器后移除。\n`, { mode: 0o600 });
await chmod(initialPath, 0o600);
const pending = `${envPath}.pending`;
await writeFile(pending, updated, { mode: 0o600 });
await rename(pending, envPath);
await chmod(envPath, 0o600);
console.log(`登录配置已写入 .env.local。账号：${username}。密码保存在 .runtime/initial-login.txt（仅当前用户可读）。重启服务后生效。`);
