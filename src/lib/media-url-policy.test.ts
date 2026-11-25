import assert from "node:assert/strict";
import test from "node:test";
import { assertPublicMediaUrl, isPublicAddress } from "./media-url-policy";

test("address policy rejects local and private IPv4 and IPv6", () => {
  for (const address of ["127.0.0.1", "10.0.0.2", "172.16.2.3", "192.168.1.2", "169.254.169.254", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1"]) {
    assert.equal(isPublicAddress(address), false, address);
  }
  assert.equal(isPublicAddress("203.0.113.8"), true);
  assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
});

test("URL policy validates every resolved address", async () => {
  await assert.rejects(assertPublicMediaUrl("http://127.0.0.1/a"), /公网/);
  await assert.rejects(assertPublicMediaUrl("https://public.test/a", async () => ["203.0.113.8", "10.0.0.1"]), /公网/);
  await assert.doesNotReject(assertPublicMediaUrl("https://public.test/a", async () => ["203.0.113.8"]));
});

test("URL policy rejects credentials unsafe schemes and disguised loopback", async () => {
  await assert.rejects(assertPublicMediaUrl("https://user:pass@public.test/a", async () => ["203.0.113.8"]), /凭据/);
  await assert.rejects(assertPublicMediaUrl("file:///tmp/a"), /HTTP/);
  await assert.rejects(assertPublicMediaUrl("http://0x7f000001/a"), /公网/);
  await assert.rejects(assertPublicMediaUrl("http://localhost/a"), /公网/);
});
