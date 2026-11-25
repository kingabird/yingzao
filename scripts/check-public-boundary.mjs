import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import ts from 'typescript';

const root=process.cwd();
if(existsSync('.private-build.json'))throw new Error('私有组合工作区不能作为公开代码发布');
const gitRoot=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
if(resolve(gitRoot)!==resolve(root))throw new Error('公开检查只能在独立公开仓库根目录运行');
const manifest=JSON.parse(readFileSync('public-files.json','utf8'));
const allowed=new Set(manifest.files);
const paths=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const errors=[];
for(const path of paths){
 if(!allowed.has(path))errors.push(`未批准公开的文件：${path}`);
 if(/^src\/app\/(?:api\/)?(?:consulting|creative|creative-projects)(?:\/|$)/.test(path)||/^src\/lib\/(?:consult|creative)/.test(path))errors.push(`私有模块不能进入公开库：${path}`);
 if(!/\.(?:[cm]?[jt]sx?)$/.test(path))continue;
 const source=readFileSync(path,'utf8');const ast=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true);
 function check(value){
  if(!value.startsWith('.')&&!value.startsWith('@/'))return;
  const base=value.startsWith('@/')?resolve(root,'src',value.slice(2)):resolve(root,dirname(path),value);
  const candidates=[base,...['.ts','.tsx','.js','.mjs','.json','/index.ts','/index.tsx'].map(s=>base+s)];
  const found=candidates.find(p=>existsSync(p)&&allowed.has(relative(root,p).split('\\').join('/')));
  if(!found)errors.push(`本地依赖不在公开清单：${path} → ${value}`);
 }
 function visit(node){
  if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier))check(node.moduleSpecifier.text);
  if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword&&ts.isStringLiteral(node.arguments[0]))check(node.arguments[0].text);
  ts.forEachChild(node,visit);
 }
 visit(ast);
}
if(errors.length){console.error([...new Set(errors)].join('\n'));process.exit(1);}
console.log(`公开边界通过：${paths.length} 个文件，无未批准文件或私有依赖。`);
