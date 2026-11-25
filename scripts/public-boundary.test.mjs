import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync}from'node:fs';
import {tmpdir}from'node:os';import{join}from'node:path';import{fileURLToPath}from'node:url';import{execFileSync,spawnSync}from'node:child_process';
test('new unapproved modules fail the public boundary check',()=>{
 const root=mkdtempSync(join(tmpdir(),'yingzao-public-policy-'));
 try{
  execFileSync('git',['init','-q'],{cwd:root});
  writeFileSync(join(root,'public-files.json'),JSON.stringify({files:['public-files.json']}));
  mkdirSync(join(root,'src/app/future-internal'),{recursive:true});writeFileSync(join(root,'src/app/future-internal/page.tsx'),'export default function Page(){return null}');
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('./check-public-boundary.mjs',import.meta.url))],{cwd:root,encoding:'utf8'});
  assert.equal(r.status,1);assert.match(r.stderr,/未批准公开的文件.*future-internal/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
