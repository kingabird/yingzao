export type LocalMutationSource = "same-origin" | "same-origin-or-extension" | "bearer-capability";
export type LocalMutationContentType = "json" | "multipart" | "none";

export type LocalMutationPolicy = {
  source?: LocalMutationSource;
  contentType?: LocalMutationContentType;
};

const extensionOriginPattern = /^chrome-extension:\/\/[a-p]{32}$/;
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export class LocalRequestPolicyError extends Error {
  constructor(public status: 401 | 403 | 415, public code: string, message: string) {
    super(message);
    this.name = "LocalRequestPolicyError";
  }
}

export function isChromeExtensionOrigin(origin: string | null): origin is string {
  return Boolean(origin && extensionOriginPattern.test(origin));
}

export function isLocalRequestOrigin(requestUrl: string, source: string | null) {
  if (!source) return false;
  try {
    const requestOrigin = new URL(requestUrl);
    const sourceOrigin = new URL(source);
    if (requestOrigin.origin === sourceOrigin.origin) return true;
    return requestOrigin.protocol === sourceOrigin.protocol
      && requestOrigin.port === sourceOrigin.port
      && loopbackHosts.has(requestOrigin.hostname)
      && loopbackHosts.has(sourceOrigin.hostname);
  } catch {
    return false;
  }
}

export function isTrustedLocalRequestSource(
  requestUrl: string,
  origin: string | null,
  referer: string | null,
  allowExtension = false,
) {
  if (origin && origin !== "null") {
    return isLocalRequestOrigin(requestUrl, origin) || (allowExtension && isChromeExtensionOrigin(origin));
  }
  if (!referer) return false;
  try {
    return isLocalRequestOrigin(requestUrl, new URL(referer).origin);
  } catch {
    return false;
  }
}

function unsupportedContentType(): never {
  throw new LocalRequestPolicyError(415, "unsupported_media_type", "请求内容类型不受支持");
}

function isConfiguredSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  let source: URL;
  try {
    source = new URL(origin && origin !== "null" ? origin : request.headers.get("referer") || "");
  } catch {
    return false;
  }
  if (source.protocol !== "http:" && source.protocol !== "https:") return false;
  // Next.js may use its loopback listener in request.url. Only accept explicitly
  // configured public origins, also matching the actual Host (not proxy headers).
  if (request.headers.get("host")?.toLowerCase() !== source.host) return false;
  return (process.env.YINGZAO_TRUSTED_ORIGINS || "").split(",").some(value => {
    const configured = value.trim();
    try {
      const url = new URL(configured);
      return configured === url.origin && url.origin === source.origin;
    } catch {
      return false;
    }
  });
}

function assertContentType(request: Request, expected: LocalMutationContentType) {
  const header = request.headers.get("content-type")?.trim() || "";
  const mediaType = header.split(";", 1)[0]?.trim().toLowerCase() || "";
  if (expected === "json") {
    if (mediaType !== "application/json") unsupportedContentType();
    return;
  }
  if (expected === "multipart") {
    const hasBoundary = /(?:^|;)\s*boundary=(?:"[^"]+"|[^;\s][^;]*)/i.test(header);
    if (mediaType !== "multipart/form-data" || !hasBoundary) unsupportedContentType();
    return;
  }
  const contentLength = request.headers.get("content-length");
  const hasDeclaredBody = (contentLength !== null && !/^0+$/.test(contentLength.trim()))
    || request.headers.has("transfer-encoding");
  if (header || hasDeclaredBody) unsupportedContentType();
}

export function assertTrustedMutationRequest(request: Request, policy: LocalMutationPolicy = {}) {
  const source = policy.source ?? "same-origin";
  if (source === "bearer-capability") {
    const match = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]?.trim()) {
      throw new LocalRequestPolicyError(401, "missing_capability", "缺少发布交接凭证");
    }
  } else if (!isTrustedLocalRequestSource(
    request.url,
    request.headers.get("origin"),
    request.headers.get("referer"),
    source === "same-origin-or-extension",
  ) && !isConfiguredSameOriginRequest(request)) {
    throw new LocalRequestPolicyError(403, "untrusted_origin", "不允许从这个来源修改映造数据");
  }
  assertContentType(request, policy.contentType ?? "none");
}
