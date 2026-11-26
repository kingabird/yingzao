import assert from "node:assert/strict";
import test from "node:test";
import { readPublicationImage } from "../extensions/yingzao-capture/publication-image.mjs";
import { LOCAL_SERVICE_BASES, localCaptureSession } from "../extensions/yingzao-capture/service-target.mjs";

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

test("local-only extension discards an old cloud capture ID and keeps the unsaved draft", () => {
  assert.deepEqual(LOCAL_SERVICE_BASES, ["http://127.0.0.1:3000", "http://localhost:3000"]);
  const old = { serviceTarget: "cloud", rawText: "fixture prompt", sourceUrl: "https://example.com/source", capture: { id: "cloud-record" }, images: [{ url: "https://example.com/image.png" }] };
  const local = localCaptureSession(old);
  assert.equal(local.serviceTarget, "local");
  assert.equal(local.capture, undefined);
  assert.equal(local.pendingCapture.rawText, old.rawText);
  assert.deepEqual(local.images, old.images);
  assert.equal(localCaptureSession(local), local);
});

test("publication image requests reject the former cloud target before fetching", async () => {
  const cloudSession = { ...session, localBase: "https://studio.example.org" };
  await assert.rejects(readPublicationImage(cloudSession, "image-a", async () => {
    assert.fail("unexpected network request");
  }), /发布图片请求无效/);
});
