import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveAsDigitalAssetDialog from "@/app/digital-assets/save-as-digital-asset-dialog";
import { digitalAssetFixture } from "./test-support/digital-asset-fixtures";

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

test("viewing and cancelling a digital asset draft do not write; explicit confirmation preserves its source", async () => {
  const source = { type: "prompt-result" as const, promptId: "prompt", resultId: "result" };
  const writes: Array<{ url: string; body: { sourceRequest: object; name: string } }> = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(init?.method, "POST");
    writes.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return Response.json(digitalAssetFixture());
  };
  render(<SaveAsDigitalAssetDialog source={source} defaultName="人物草稿" referenceLabel="确认结果" />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "存为数字资产" }));
  assert.equal(writes.length, 0);
  await user.click(screen.getByRole("button", { name: "取消" }));
  assert.ok(!screen.queryByRole("dialog"));
  assert.equal(writes.length, 0);
  await user.click(screen.getByRole("button", { name: "存为数字资产" }));
  await user.click(screen.getByRole("button", { name: "确认入库" }));
  await waitFor(() => assert.equal(writes.length, 1));
  assert.equal(writes[0].url, "/api/digital-assets");
  assert.deepEqual(writes[0].body.sourceRequest, source);
  assert.equal(writes[0].body.name, "人物草稿");
  assert.ok(await screen.findByText("数字资产已保存"));
});
