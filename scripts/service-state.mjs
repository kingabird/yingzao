export const SERVICE_ID = "yingzao-local-service-v1";

export function parseServiceRecord(text) {
  try {
    const value = JSON.parse(text);
    if (
      value?.service !== SERVICE_ID
      || !Number.isInteger(value.pid)
      || value.pid <= 0
      || !Number.isInteger(value.port)
      || value.port <= 0
      || value.port > 65535
      || typeof value.startedAt !== "string"
    ) return null;

    return {
      service: SERVICE_ID,
      pid: value.pid,
      port: value.port,
      startedAt: value.startedAt,
      ...(typeof value.hostname === "string" ? { hostname: value.hostname } : {}),
    };
  } catch {
    return null;
  }
}

export function commandMatchesService(command, managerPath) {
  return command.includes(managerPath) && command.includes(" __host");
}
