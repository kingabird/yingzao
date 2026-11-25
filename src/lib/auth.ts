import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const AUTH_COOKIE = "yingzao_session";
export const SESSION_SECONDS = 12 * 60 * 60;
const hashPattern = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/;
export const SCRYPT_OPTIONS = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
export type AuthConfig = { username: string; passwordHash: string; sessionSecret: string };

export function readAuthConfig(environment: Record<string, string | undefined> = process.env): AuthConfig | null {
  const username = environment.YINGZAO_AUTH_USERNAME?.trim();
  const passwordHash = environment.YINGZAO_AUTH_PASSWORD_HASH;
  const sessionSecret = environment.YINGZAO_AUTH_SECRET;
  if (!username || username.length > 64 || !passwordHash || !hashPattern.test(passwordHash) || !sessionSecret || sessionSecret.length < 32) return null;
  return { username, passwordHash, sessionSecret };
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, SCRYPT_OPTIONS, (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function createPasswordHash(password: string) {
  if (password.length < 12 || password.length > 512) throw new Error("密码须为 12–512 个字符");
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("hex")}:${(await deriveKey(password, salt)).toString("hex")}`;
}

export async function verifyPassword(password: string, hash: string) {
  const match = hashPattern.exec(hash);
  if (!match || !password || password.length > 512) return false;
  const actual = await deriveKey(password, Buffer.from(match[1], "hex"));
  return timingSafeEqual(actual, Buffer.from(match[2], "hex"));
}

function signature(payload: string, config: AuthConfig) {
  // Rotating any credential invalidates sessions without a separate database.
  const key = createHash("sha256").update(JSON.stringify([config.username, config.passwordHash, config.sessionSecret])).digest();
  return createHmac("sha256", key).update(payload).digest("hex");
}

export function createSessionToken(config: AuthConfig, now = Math.floor(Date.now() / 1000)) {
  const payload = `v1.${now}.${now + SESSION_SECONDS}.${randomBytes(24).toString("hex")}`;
  return `${payload}.${signature(payload, config)}`;
}

export function verifySessionToken(token: string | null | undefined, config: AuthConfig | null, now = Math.floor(Date.now() / 1000)) {
  if (!config || !token || token.length > 256) return false;
  const match = /^(v1\.(\d{1,12})\.(\d{1,12})\.[a-f0-9]{48})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return false;
  const issuedAt = Number(match[2]), expiresAt = Number(match[3]);
  if (issuedAt > now || expiresAt <= now || expiresAt - issuedAt !== SESSION_SECONDS) return false;
  return timingSafeEqual(Buffer.from(signature(match[1], config), "hex"), Buffer.from(match[4], "hex"));
}

export function safeReturnPath(value: unknown) {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    let decoded = value;
    for (let index = 0; index < 5; index++) {
      if (decoded.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(decoded)) return "/";
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
    const url = new URL(value, "http://yingzao.local");
    if (url.origin !== "http://yingzao.local" || /^\/(?:login|api|_next)(?:\/|$)/.test(url.pathname)) return "/";
    return `${url.pathname}${url.search}`;
  } catch { return "/"; }
}
