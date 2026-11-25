import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectionFragment } from "./prompt-composer";
import { GET as list, POST } from "@/app/api/prompt-combinations/route";
import { GET, PUT, DELETE } from "@/app/api/prompt-combinations/[id]/route";
test("API CRUD preserves text, protects origin and rejects stale updates", async () => {
  const dir = await mkdtemp(join(tmpdir(),"combination-api-"));
  const previous = process.env.YINGZAO_PROMPT_COMBINATIONS_PATH;
  const previousOrigins = process.env.YINGZAO_TRUSTED_ORIGINS;
  process.env.YINGZAO_PROMPT_COMBINATIONS_PATH = join(dir,"library.json");
  process.env.YINGZAO_TRUSTED_ORIGINS = "http://yingzao.me:3000";
  const input = {name:"非人物组合",selections:{},custom:"",text:"金属产品，窗边逆光",blocks:[{id:"fragment-a",name:"暂存片段",text:"尚未启用的细节",target:"产品",enabled:false}]};
  const request = (method:string, body:unknown,origin="http://localhost:3000") => new Request("http://localhost:3000/api/prompt-combinations",{method,headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)});
  try {
    assert.equal((await POST(request("POST",input,"https://untrusted.example"))).status,403);
    assert.equal((await POST(request("POST",null))).status,400);
    const created = await POST(request("POST",input));
    assert.equal(created.status,201);
    const saved = await created.json();
    assert.deepEqual(saved.blocks,input.blocks);
    const context = {params:Promise.resolve({id:saved.id})};
    assert.equal((await (await GET(new Request("http://localhost:3000"),context)).json()).text,input.text);
    assert.equal((await PUT(request("PUT",{...input,text:"修改",revision:1}),context)).status,200);
    assert.equal((await PUT(request("PUT",{...input,revision:1}),context)).status,409);
    assert.equal((await DELETE(request("DELETE",{revision:2}),context)).status,204);
    assert.deepEqual(await (await list()).json(),{combinations:[]});
    const fragment = selectionFragment("独立发型片段", { hairLength: ["hairLength-2", "hairLength-3"] });
    const domainRequest = (body: unknown, origin = "http://yingzao.me:3000") => new Request("http://127.0.0.1:3000/api/prompt-combinations", {
      method: "POST", headers: { origin, host: "yingzao.me:3000", "content-type": "application/json" }, body: JSON.stringify(body),
    });
    assert.equal((await POST(domainRequest(fragment, "https://untrusted.example"))).status, 403);
    const fragmentResponse = await POST(domainRequest(fragment));
    assert.equal(fragmentResponse.status, 201);
    const fragmentSaved = await fragmentResponse.json();
    const fragmentContext = { params: Promise.resolve({ id: fragmentSaved.id }) };
    const reread = await (await GET(new Request("http://localhost:3000"), fragmentContext)).json();
    assert.deepEqual(reread.selections, fragment.selections);
    assert.equal(reread.text, fragment.text);
    assert.equal(reread.custom, "");
    assert.deepEqual(reread.blocks, []);
    assert.equal((await POST(request("POST", fragment))).status, 409);
    assert.equal((await DELETE(request("DELETE", {revision:1}), fragmentContext)).status, 204);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_PROMPT_COMBINATIONS_PATH;
    else process.env.YINGZAO_PROMPT_COMBINATIONS_PATH = previous;
    if (previousOrigins === undefined) delete process.env.YINGZAO_TRUSTED_ORIGINS;
    else process.env.YINGZAO_TRUSTED_ORIGINS = previousOrigins;
    await rm(dir,{recursive:true,force:true});
  }
});
