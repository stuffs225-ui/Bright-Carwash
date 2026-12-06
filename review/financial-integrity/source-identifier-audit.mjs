import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
const manifest=JSON.parse(readFileSync(new URL("./deployment-source-manifest.json",import.meta.url),"utf8"));
const tree=new Map(execFileSync("git",["ls-tree","-r",manifest.base],{encoding:"utf8"}).trimEnd().split("\n").map(line=>{const [meta,path]=line.split("\t");return [path,meta.split(" ")[2]]}));
let rawIdMatches=0,gitIdMatches=0,missing=0,unverified=0;
for(const {path,deploymentFileId} of manifest.files){
 const gitId=tree.get(path);
 if(!gitId){missing++;console.log("MISSING",path);continue;}
 const data=execFileSync("git",["cat-file","blob",gitId],{maxBuffer:32*1024*1024});
 const rawSha1=createHash("sha1").update(data).digest("hex");
 if(rawSha1===deploymentFileId)rawIdMatches++;
 if(gitId===deploymentFileId)gitIdMatches++;
 if(rawSha1!==deploymentFileId&&gitId!==deploymentFileId){unverified++;console.log("ID_NOT_MATCHING",path);}
}
console.log(JSON.stringify({deployment:manifest.deployment,total:manifest.files.length,rawIdMatches,gitIdMatches,missing,unverified,releaseProven:false}));
console.log("Identifier comparison is diagnostic, not release authorization; verify full source bytes.");
