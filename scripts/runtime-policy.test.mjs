import assert from "node:assert/strict";
import test from "node:test";
import { listenerHostname, requiresAuthentication } from "../src/lib/runtime-policy.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("local mode cannot bind outside loopback; server mode never disables login", () => {
  for (const host of ["0.0.0.0", "::", "192.168.1.8", "studio.example"]) {
    assert.throws(() => listenerHostname({ YINGZAO_DEPLOYMENT_TARGET: "local", YINGZAO_HOSTNAME: host }), /local/);
    assert.equal(listenerHostname({ YINGZAO_DEPLOYMENT_TARGET: "server", YINGZAO_HOSTNAME: host }), host);
  }
  for (const host of ["127.0.0.1", "localhost", "::1"]) assert.equal(listenerHostname({ YINGZAO_DEPLOYMENT_TARGET: "local", YINGZAO_HOSTNAME: host }), host);
  assert.equal(listenerHostname({}), "127.0.0.1");
  assert.equal(requiresAuthentication({}), true);
  assert.equal(requiresAuthentication({ YINGZAO_DEPLOYMENT_TARGET: "server" }), true);
  assert.equal(requiresAuthentication({ YINGZAO_DEPLOYMENT_TARGET: "typo" }), true);
  assert.equal(requiresAuthentication({ YINGZAO_DEPLOYMENT_TARGET: "local" }), false);
  assert.throws(() => listenerHostname({ YINGZAO_DEPLOYMENT_TARGET: "typo" }));
});

test("actual npm entry point refuses unsafe local startup before spawning Next", () => {
  const directory = mkdtempSync(join(tmpdir(), "yingzao-listener-policy-"));
  try {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("./next-server.mjs", import.meta.url)), "start"], {
      cwd: directory,
      env: { ...process.env, YINGZAO_DEPLOYMENT_TARGET: "local", YINGZAO_HOSTNAME: "0.0.0.0" },
      encoding: "utf8", timeout: 5000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /local 模式只允许监听/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
