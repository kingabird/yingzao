import assert from "node:assert/strict";
import { test } from "node:test";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { GET, PUT, POST } from "@/app/api/prompt-fragments/route";
import { builtinPromptFragments, requiresReferenceImages } from "./prompt-reference-guidance";

test("fragment overrides persist by stable ID, protect concurrent edits and reject untrusted writes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "prompt-fragments-"));
  const previous = process.env.YINGZAO_PROMPT_FRAGMENTS_PATH;
  const path = join(dir, "fragments.json");
  process.env.YINGZAO_PROMPT_FRAGMENTS_PATH = path;
  const request = (body: unknown, origin = "http://localhost:3000") => new Request("http://localhost:3000/api/prompt-fragments", {
    method: "PUT", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  try {
    const defaults = (await (await GET()).json()).fragments;
    assert.equal(defaults.length, builtinPromptFragments.length);
    await assert.rejects(access(path));
    const input = { ...defaults[0], name: "编辑后的片段", text: "保留自然面部纹理。" };
    assert.equal((await PUT(request(input, "https://untrusted.example"))).status, 403);
    assert.equal((await PUT(request({ ...input, id: "unknown" }))).status, 404);
    for (const patch of [{ name: " " }, { text: " " }, { name: "字".repeat(81) }, { text: "字".repeat(12001) }, { revision: -1 }]) {
      assert.equal((await PUT(request({ ...input, ...patch }))).status, 400);
    }
    await assert.rejects(access(path));
    const responses = await Promise.all([PUT(request(input)), PUT(request({ ...input, text: "另一窗口" }))]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    const saved = await responses.find(response => response.status === 200)!.json();
    const reread = (await (await GET()).json()).fragments;
    assert.deepEqual(reread[0], saved);
    assert.equal(saved.revision, 1);
    assert.deepEqual(reread.slice(1), defaults.slice(1));
    assert.equal((JSON.parse(await readFile(path, "utf8"))).fragments.length, 1);
    assert.equal(builtinPromptFragments[0].name, "正面标准照");
    const revised = await PUT(request({ ...saved, text: "再次修改", section: "场景" }));
    assert.equal(revised.status, 200);
    assert.equal((await revised.json()).section, defaults[0].section);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_PROMPT_FRAGMENTS_PATH;
    else process.env.YINGZAO_PROMPT_FRAGMENTS_PATH = previous;
    await rm(dir, { recursive: true, force: true });
  }
});

test("series pose and clean facial texture snippets remain independent", () => {
  const pose = builtinPromptFragments.find(item => item.name === "系列独立姿态")!;
  const face = builtinPromptFragments.find(item => item.name === "面部质感克制")!;
  assert.match(pose.text, /不沿用上一张的姿势、动作、视线、表情和构图/);
  assert.match(face.text, /保留既定光照方向与明暗层次/);
  assert.equal(requiresReferenceImages({}, [{ ...pose, enabled: true, target: "" }]), true);
  assert.equal(requiresReferenceImages({}, [{ ...face, enabled: true, target: "" }]), false);
});


test("custom fragments create, reload and edit alongside legacy overrides with protected writes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "custom-fragments-"));
  const previous = process.env.YINGZAO_PROMPT_FRAGMENTS_PATH;
  process.env.YINGZAO_PROMPT_FRAGMENTS_PATH = join(dir, "fragments.json");
  const request = (body: unknown, origin = "http://localhost:3000") => new Request("http://localhost:3000/api/prompt-fragments", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  try {
    const original = (await (await GET()).json()).fragments;
    const legacy = await (await PUT(request({ ...original[0], name: "旧版编辑", text: "保留已有覆盖值" }))).json();
    const input = { name: "窗边暖光", text: "柔和的午后阳光从侧面照入。", section: "光线与色彩" };
    assert.equal((await POST(request(input, "https://foreign.example"))).status, 403);
    for (const invalid of [null, { ...input, name: " " }, { ...input, text: " " }, { ...input, section: "未知" }, { ...input, text: "字".repeat(12001) }]) {
      assert.equal((await POST(request(invalid))).status, 400);
    }
    const attempts = await Promise.all([POST(request(input)), POST(request(input))]);
    assert.deepEqual(attempts.map(item => item.status).sort(), [201, 409]);
    const created = await attempts.find(item => item.status === 201)!.json();
    assert.match(created.id, /^user:/);
    assert.equal(created.revision, 1);
    let all = (await (await GET()).json()).fragments;
    assert.equal(all.length, original.length + 1);
    assert.deepEqual(all[0], legacy);
    assert.deepEqual(all.at(-1), created);
    const changes = { ...created, name: "窗边光线", text: "改为冷色漫射光。", section: "场景" };
    assert.equal((await PUT(request(changes))).status, 200);
    assert.equal((await PUT(request(changes))).status, 409);
    assert.equal((await PUT(request({ ...changes, id: "user:00000000-0000-4000-8000-000000000000" }))).status, 404);
    all = (await (await GET()).json()).fragments;
    assert.deepEqual(all.at(-1), { ...changes, revision: 2 });
    assert.deepEqual(all[0], legacy);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_PROMPT_FRAGMENTS_PATH;
    else process.env.YINGZAO_PROMPT_FRAGMENTS_PATH = previous;
    await rm(dir, { recursive: true, force: true });
  }
});
