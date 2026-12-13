// Per-device encrypted IndexedDB outbox for the shared worker-link workflow.
// Never persist the raw bearer URL or worker capability token.
export type WorkerSubmission={
 presetId:string;addons:string[];cash:number;card:number;discount:number;
 notes:string;customerPhone:string|null;whatsappConsent:boolean;mutationId:string;recordedAt?:string;
 collectionSource?:"direct"|"oil_invoice";
 /** Optional small JPEG, encrypted inside the existing registration outbox; never sent in the financial request. */
 photoDataUrl?:string;
 display?:{carType:string;serviceType:string};
 oneTime?:{enabled:true;carType:string;service:string;price:number;addons:{name:string;price:number}[];reason:string};
};
export type WorkerCatalog={
 label:string;
 presets:Array<{id:string;car_type:string;service_type:string;amount:number}>;
 addons:Array<{id:string;name:string;price:number}>;
 discountLimit?:number;manualServiceEnabled?:boolean;manualAddonEnabled?:boolean;
};
export type QueuedWorkerRecord={id:string;payload:WorkerSubmission;createdAt:string};
export type WorkerDraft={
 presetId:string;carType:string;showServiceChoices?:boolean;manualMode:boolean;manualService:string;manualPrice:string;priceReason:string;
 selectedAddons:string[];method:"cash"|"card"|"mixed";discount:string;showDiscount:boolean;
 cash:string;card:string;customerPhone:string;notes:string;
};
type Stored={id:string;linkHash:string;iv:number[];cipher:number[];createdAt:string};
type StoredDraft={hash:string;iv:number[];cipher:number[];savedAt:number};
const DATABASE="bright-carwash-worker-encrypted-outbox-v1";
const LIMIT=1000;
export function managerRegistrationNamespace(userId:string):string{if(!/^[0-9a-f-]{36}$/i.test(userId))return "";return userId.toLowerCase().replace(/-/g,"").padEnd(64,"0");}
function outboxChanged(){if(typeof window!=="undefined")window.dispatchEvent(new Event("worker-outbox-changed"));}
export async function requestWorkerStoragePersistence(){try{if(navigator.storage?.persisted&&await navigator.storage.persisted())return true;return await navigator.storage?.persist?.()===true;}catch{return false;}}

function result<T>(request:IDBRequest<T>):Promise<T>{
 return new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||Error("IndexedDB error"));
 });
}
function complete(tx:IDBTransaction):Promise<void>{
 return new Promise((resolve,reject)=>{
  tx.oncomplete=()=>resolve();
  tx.onerror=()=>reject(tx.error||Error("IndexedDB transaction error"));
  tx.onabort=()=>reject(tx.error||Error("IndexedDB transaction aborted"));
 });
}
function open():Promise<IDBDatabase>{
 if(typeof indexedDB==="undefined"||typeof crypto==="undefined"||!crypto.subtle)
  return Promise.reject(Error("Secure local storage unavailable"));
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(DATABASE,2);
  request.onupgradeneeded=()=>{
   const db=request.result;
   if(!db.objectStoreNames.contains("keys"))db.createObjectStore("keys",{keyPath:"id"});
   if(!db.objectStoreNames.contains("records"))db.createObjectStore("records",{keyPath:"id"});
   if(!db.objectStoreNames.contains("catalogs"))db.createObjectStore("catalogs",{keyPath:"hash"});
   if(!db.objectStoreNames.contains("drafts"))db.createObjectStore("drafts",{keyPath:"hash"});
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||Error("Unable to open encrypted outbox"));
 });
}
async function fingerprint(token:string):Promise<string>{
 if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid worker link");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
 return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,"0")).join("");
}
async function deviceKey(db:IDBDatabase):Promise<CryptoKey>{
 const candidate=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const tx=db.transaction("keys","readwrite");
 const done=complete(tx);
 const store=tx.objectStore("keys");
 const row=await result(store.get("device") as IDBRequest<{id:string;key:CryptoKey}|undefined>);
 if(!row)store.put({id:"device",key:candidate});
 await done;
 return row?.key||candidate;
}
export async function storeWorkerCatalog(token:string,catalog:WorkerCatalog):Promise<void>{
 const hash=await fingerprint(token),db=await open();
 try{
  const tx=db.transaction("catalogs","readwrite"),done=complete(tx);
  tx.objectStore("catalogs").put({hash,catalog,savedAt:Date.now()});
  await done;
 }finally{db.close();}
}
export async function loadWorkerCatalog(token:string):Promise<WorkerCatalog|null>{
 const hash=await fingerprint(token),db=await open();
 try{
  const row=await result(db.transaction("catalogs","readonly").objectStore("catalogs")
   .get(hash) as IDBRequest<{catalog:WorkerCatalog;savedAt:number}|undefined>);
  if(!row||Date.now()-row.savedAt>14*86400000)return null;
  return row.catalog;
 }finally{db.close();}
}
export function queueWorkerRecord(token:string,payload:WorkerSubmission):Promise<void>{
 return queueWorkerRecords(token,[payload]);
}

export async function queueWorkerRecords(token:string,payloads:WorkerSubmission[]):Promise<void>{
 if(!payloads.length||payloads.length>LIMIT)throw Error("Offline queue limit reached");
 if(payloads.some(p=>!/^[a-f0-9-]{36}$/i.test(p.mutationId)))throw Error("Invalid request ID");
 const hash=await fingerprint(token),db=await open();
 try{
  const key=await deviceKey(db);
  const createdAt=new Date().toISOString();
  const encrypted=await Promise.all(payloads.map(async payload=>{
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const bytes=new TextEncoder().encode(JSON.stringify(payload));
   const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,bytes));
   return {id:payload.mutationId,linkHash:hash,createdAt,iv:Array.from(iv),cipher:Array.from(cipher)} satisfies Stored;
  }));
  const tx=db.transaction("records","readwrite"),done=complete(tx);
  const records=tx.objectStore("records");
  const current=await result(records.getAll() as IDBRequest<Stored[]>);
  const ids=new Set([...current,...encrypted].map(record=>record.id));
  const error=current.length+encrypted.length>LIMIT?"Offline queue limit reached":
   ids.size!==current.length+encrypted.length?"Duplicate queued request ID":null;
  if(error){
   tx.abort();
   await done.catch(()=>{});
   throw Error(error);
  }
  for(const entry of encrypted)records.add(entry);
  await done;outboxChanged();
 }finally{db.close();}
}
export async function listWorkerRecords(token:string):Promise<QueuedWorkerRecord[]>{
 const hash=await fingerprint(token),db=await open();
 try{
  const key=await deviceKey(db);
  const rows=await result(db.transaction("records","readonly").objectStore("records").getAll() as IDBRequest<Stored[]>);
  const decoded:QueuedWorkerRecord[]=[];
  for(const row of rows.filter(r=>r.linkHash===hash)){
   const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(row.iv)},
     key,new Uint8Array(row.cipher));
   decoded.push({id:row.id,createdAt:row.createdAt,
    payload:JSON.parse(new TextDecoder().decode(plain)) as WorkerSubmission});
  }
  return decoded.sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
 }finally{db.close();}
}
export async function deleteWorkerRecord(id:string):Promise<void>{
 const db=await open();
 try{
  const tx=db.transaction("records","readwrite"),done=complete(tx);
  tx.objectStore("records").delete(id);
  await done;outboxChanged();
 }finally{db.close();}
}

/** Preserve only an in-progress form with the device's non-extractable AES-GCM key.
 * Customer phone and notes must never be written to localStorage. */
export async function storeWorkerDraft(token:string,draft:WorkerDraft):Promise<void>{
 const hash=await fingerprint(token),db=await open();
 try{
  const key=await deviceKey(db);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=new TextEncoder().encode(JSON.stringify(draft));
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,bytes));
  const tx=db.transaction("drafts","readwrite"),done=complete(tx);
  tx.objectStore("drafts").put({hash,iv:Array.from(iv),cipher:Array.from(cipher),
   savedAt:Date.now()} satisfies StoredDraft);
  await done;
 }finally{db.close();}
}
export async function loadWorkerDraft(token:string):Promise<WorkerDraft|null>{
 const hash=await fingerprint(token),db=await open();
 try{
  const row=await result(db.transaction("drafts","readonly").objectStore("drafts")
   .get(hash) as IDBRequest<StoredDraft|undefined>);
  if(!row)return null;
  const key=await deviceKey(db);
  const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(row.iv)},
   key,new Uint8Array(row.cipher));
  return JSON.parse(new TextDecoder().decode(bytes)) as WorkerDraft;
 }finally{db.close();}
}
export async function deleteWorkerDraft(token:string):Promise<void>{
 const hash=await fingerprint(token),db=await open();
 try{
  const tx=db.transaction("drafts","readwrite"),done=complete(tx);
  tx.objectStore("drafts").delete(hash);
  await done;
 }finally{db.close();}
}

/** Never approve a day while locally stored registrations for the manager
 * namespace are known. A different offline device cannot be inspected. */
export async function hasPendingManagerRegistrations(userId:string,day:string):Promise<boolean>{
 const namespace=managerRegistrationNamespace(userId);
 if(!namespace)throw Error("Manager identity unavailable");
 const rows=await listWorkerRecords(namespace);
 const localDay=(s:string)=>{const f=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"});const p=f.formatToParts(new Date(s));return p.find(x=>x.type==="year")?.value+"-"+p.find(x=>x.type==="month")?.value+"-"+p.find(x=>x.type==="day")?.value;};
 return rows.some(row=>!row.payload.recordedAt||localDay(row.payload.recordedAt)===day);
}

export async function countWorkerRecords(token:string):Promise<number>{const hash=await fingerprint(token),db=await open();try{const rows=await result(db.transaction("records","readonly").objectStore("records").getAll() as IDBRequest<Stored[]>);return rows.filter(row=>row.linkHash===hash).length;}finally{db.close();}}
