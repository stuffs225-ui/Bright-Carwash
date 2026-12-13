import {createHash} from "node:crypto";
export function photoDigest(bytes:Uint8Array){return createHash("sha256").update(bytes).digest("hex");}
export function validImageSignature(bytes:Uint8Array,type:string){
 if(bytes.length<100)return false;
 if(type==="image/jpeg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
 if(type==="image/png")return [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(type==="image/webp")return String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
 return false;
}
export function registrationPhotoPath(id:string,mutation:string,bytes:Uint8Array,extension:string){
 return "active/"+id+"/registration-"+mutation+"-"+photoDigest(bytes)+"."+extension;
}
