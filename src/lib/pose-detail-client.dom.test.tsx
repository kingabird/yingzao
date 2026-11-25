import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import PoseDetailClient from "@/app/poses/[slug]/pose-detail-client";
import type { PoseAsset } from "@/lib/pose-assets";
import { poseAssetFixture } from "@/lib/test-support/digital-asset-fixtures";

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function mockSuccessfulPatch(pose: PoseAsset) {
  globalThis.fetch = async (_input, init) => {
    assert.equal(init?.method, "PATCH");
    const changes = JSON.parse(String(init?.body)) as Partial<PoseAsset>;
    return new Response(JSON.stringify({ ...pose, ...changes, revision: pose.revision + 1 }), {
      headers: { "content-type": "application/json" },
      status: 200,
    });
  };
}

test("saving the action profile closes its edit dialog after a successful response", async () => {
  const pose = poseAssetFixture();
  mockSuccessfulPatch(pose);
  let closed = 0;

  render(<PoseDetailClient initialPose={pose} onClose={() => { closed += 1; }} />);
  fireEvent.change(screen.getByRole("textbox", { name: /名称/ }), { target: { value: "更新后的动作" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  assert.equal(closed, 1);
});

test("updating a picture inside the action editor keeps the dialog open", async () => {
  const pose = poseAssetFixture();
  mockSuccessfulPatch(pose);

  let closed = 0;
  render(<PoseDetailClient initialPose={pose} onClose={() => { closed += 1; }} />);
  fireEvent.change(screen.getByRole("textbox", { name: /名称/ }), { target: { value: "尚未保存的名称" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "将 原始参考 设为主要参考" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  assert.equal(closed, 0);
  assert.ok(screen.getByText("EDIT ACTION · R02"));
  assert.ok(screen.getByRole("dialog", { name: "编辑动作" }));
  assert.equal((screen.getByRole("textbox", { name: /名称/ }) as HTMLInputElement).value, "尚未保存的名称");
});

test("a stale action editor keeps the typed profile on a 409 response", async () => {
  const pose = poseAssetFixture();
  let closed = false;
  globalThis.fetch = async (_url, init) => {
    assert.equal(JSON.parse(String(init?.body)).expectedRevision, pose.revision);
    return Response.json({ error: "资料已更新，编辑内容已保留" }, { status: 409 });
  };
  render(<PoseDetailClient initialPose={pose} onClose={() => { closed = true; }} />);
  const name = screen.getByRole("textbox", { name: /名称/ });
  fireEvent.change(name, { target: { value: "我的修改" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "保存" })); });
  assert.ok(screen.getByText("资料已更新，编辑内容已保留"));
  assert.equal((name as HTMLInputElement).value, "我的修改");
  assert.equal(closed, false);
});
