export function trustedRequest(path: string, init: RequestInit = {}) {
  const url = new URL(path, "http://127.0.0.1:3000");
  const headers = new Headers(init.headers);
  headers.set("origin", url.origin);
  return new Request(url, { ...init, headers });
}

export function trustedJsonRequest(path: string, method: string, body?: unknown) {
  return trustedRequest(path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
