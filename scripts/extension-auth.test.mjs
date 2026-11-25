import assert from "node:assert/strict";
import test from "node:test";
import { readPublicationImage } from "../extensions/yingzao-capture/publication-image.mjs";
import { serviceBases, sessionForTarget } from "../extensions/yingzao-capture/service-target.mjs";

const session = { localBase: "http://127.0.0.1:3000", publicationId: "publication-a", publicationSource: "pose", handoffToken: "fixture-publication-capability" };

test("publication image reads carry login cookies and retain their scoped capability", async () => {
  const bytes = new Uint8Array([0, 1, 128, 255]);
  const encoded = await readPublicationImage(session, "image-a", async (url, init) => {
    assert.equal(url, "http://127.0.0.1:3000/api/pose-publications/publication-a/images/image-a");
    assert.equal(init.credentials, "include");
    assert.equal(init.headers.authorization, "Bearer fixture-publication-capability");
    return new Response(bytes);
  });
  assert.deepEqual(new Uint8Array(Buffer.from(encoded, "base64")), bytes);
});

test("invalid sessions cannot choose an arbitrary URL or path", async () => {
  const noNetwork = () => { throw new Error("unexpected network request"); };
  for (const value of [null, { ...session, localBase: "https://evil.example" }, { ...session, publicationId: "../private" }, { ...session, handoffToken: "" }]) {
    await assert.rejects(readPublicationImage(value, "image-a", noNetwork), /发布图片请求无效/);
  }
  await assert.rejects(readPublicationImage(session, "../private", noNetwork), /发布图片请求无效/);
});

test("logged-out image requests surface login failure without returning bytes", async () => {
  await assert.rejects(readPublicationImage(session, "image-a", async () => new Response(null, { status: 401 })), /请先在 Chrome 中登录映造/);
});

test("cloud selection uses only the intended origin and resets foreign capture IDs", () => {
  assert.deepEqual(serviceBases("cloud"), ["https://studio.example.org"]);
  assert.deepEqual(serviceBases("untrusted"), ["http://127.0.0.1:3000", "http://localhost:3000"]);
  const old = { rawText: "fixture prompt", sourceUrl: "https://example.com/source", capture: { id: "local-record" }, images: [{ url: "https://example.com/image.png" }] };
  const cloud = sessionForTarget(old, "cloud");
  assert.equal(cloud.capture, undefined);
  assert.equal(cloud.pendingCapture.rawText, old.rawText);
  assert.deepEqual(cloud.images, old.images);
  assert.equal(sessionForTarget(cloud, "cloud"), cloud);
});

test("cloud publication image reads retain both login and capability checks", async () => {
  const base64 = await readPublicationImage({ ...session, localBase: "https://studio.example.org" }, "image-a", async (url, init) => {
    assert.equal(url, "https://studio.example.org/api/pose-publications/publication-a/images/image-a");
    assert.equal(init.credentials, "include");
    assert.equal(init.headers.authorization, `Bearer ${session.handoffToken}`);
    return new Response(new Uint8Array([1, 2, 3]));
  });
  assert.equal(base64, "AQID");
});
