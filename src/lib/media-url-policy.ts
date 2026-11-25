import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class MediaUrlPolicyError extends Error {}

function ipv4Number(address: string) {
  return address.split(".").reduce((value, part) => (value << 8) + Number(part), 0) >>> 0;
}

export function isPublicAddress(address: string) {
  if (isIP(address) === 4) {
    const value = ipv4Number(address);
    const first = value >>> 24;
    const second = (value >>> 16) & 255;
    if (first === 0 || first === 10 || first === 127 || first >= 224) return false;
    if (first === 169 && second === 254) return false;
    if (first === 172 && second >= 16 && second <= 31) return false;
    if (first === 192 && second === 168) return false;
    if (first === 100 && second >= 64 && second <= 127) return false;
    return true;
  }
  if (isIP(address) === 6) {
    const normalized = address.toLowerCase().split("%")[0];
    if (normalized === "::" || normalized === "::1") return false;
    if (normalized.startsWith("fc") || normalized.startsWith("fd") || /^fe[89ab]/.test(normalized)) return false;
    if (normalized.startsWith("ff")) return false;
    if (normalized.startsWith("::ffff:")) return isPublicAddress(normalized.slice(7));
    return true;
  }
  return false;
}

export async function assertPublicMediaUrl(
  value: string,
  resolveHost: (hostname: string) => Promise<string[]> = async (hostname) => (await lookup(hostname, { all: true, verbatim: true })).map((item) => item.address),
) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MediaUrlPolicyError("媒体地址必须是有效的 HTTP 或 HTTPS URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new MediaUrlPolicyError("媒体地址只支持 HTTP 或 HTTPS");
  if (url.username || url.password) throw new MediaUrlPolicyError("媒体地址不能包含登录凭据");
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost")) throw new MediaUrlPolicyError("媒体地址必须指向公网资源");
  const addresses = isIP(hostname) ? [hostname] : await resolveHost(hostname);
  if (!addresses.length || addresses.some((address) => !isPublicAddress(address))) throw new MediaUrlPolicyError("媒体地址必须指向公网资源");
  return url;
}
