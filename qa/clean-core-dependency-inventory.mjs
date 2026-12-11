// Read-only runtime dependency inventory. No automatic deletion: reflectively
// loaded files, test contracts, offline assets and old URL compatibility need review.
import ts from "typescript";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import path from "node:path";
const all=execFileSync("git",["ls-files","app","lib"],{encoding:"utf8"}).trim().split("\n").filter(p=>/\.tsx?$/.test(p)&&!p.endsWith(".test.ts"));
const set=new Set(all);
const roots=all.filter(p=>p.startsWith("app/")&&/\/(page|layout|route|manifest|loading|error|not-found)\.tsx?$/.test(p));
const graph=new Map();
for(const p of all){
 const source=ts.createSourceFile(p,readFileSync(p,"utf8"),ts.ScriptTarget.Latest,true);
 const deps=new Set();
 function add(spec){
  if(!spec.startsWith(".")&&!spec.startsWith("@/"))return;
  const bare=spec.startsWith("@/")?spec.slice(2):path.posix.normalize(path.posix.join(path.posix.dirname(p),spec));
  for(const f of [bare,bare+".ts",bare+".tsx",bare+"/index.ts",bare+"/index.tsx"]){if(set.has(f)){deps.add(f);break;}}
 }
 function visit(node){
  if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier))add(node.moduleSpecifier.text);
  if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword&&node.arguments.length&&ts.isStringLiteral(node.arguments[0]))add(node.arguments[0].text);
  ts.forEachChild(node,visit);
 }
 visit(source);graph.set(p,[...deps]);
}
const reachable=new Set();
function visit(p){if(reachable.has(p))return;reachable.add(p);for(const d of graph.get(p)||[])visit(d);}
roots.forEach(visit);
const unreferenced=all.filter(p=>!reachable.has(p));
console.log(JSON.stringify({roots:roots.length,modules:all.length,reachable:reachable.size,reviewCandidates:unreferenced},null,2));
