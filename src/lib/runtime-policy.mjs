export const loopbackHosts = new Set(["127.0.0.1", "localhost", "::1"]);

export function requiresAuthentication(environment = process.env) {
  return environment.YINGZAO_DEPLOYMENT_TARGET !== "local";
}

export function listenerHostname(environment = process.env) {
  const mode = environment.YINGZAO_DEPLOYMENT_TARGET || "server";
  if (mode !== "local" && mode !== "server") throw new Error("YINGZAO_DEPLOYMENT_TARGET 必须为 local 或 server");
  const hostname = environment.YINGZAO_HOSTNAME || "127.0.0.1";
  if (mode === "local" && !loopbackHosts.has(hostname)) throw new Error("免登录的 local 模式只允许监听 127.0.0.1、localhost 或 ::1；网络部署请使用 server 模式并配置登录");
  return hostname;
}
