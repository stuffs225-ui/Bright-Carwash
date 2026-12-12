import type {WorkerSubmission,QueuedWorkerRecord} from "./workerOfflineQueue";
type Listener=(rows:readonly QueuedWorkerRecord[])=>void;
// Device-local signal only; never send the access namespace or payment data over the network.
const listeners=new Map<string,Set<Listener>>();
export function subscribeCommittedCars(namespace:string,listener:Listener){
 if(!namespace)return ()=>{};
 const group=listeners.get(namespace)??new Set<Listener>();group.add(listener);listeners.set(namespace,group);
 return ()=>{group.delete(listener);if(group.size===0&&listeners.get(namespace)===group)listeners.delete(namespace);};
}
export function announceCommittedCars(namespace:string,payloads:readonly WorkerSubmission[]){
 const rows=payloads.map(payload=>({id:payload.mutationId,payload,createdAt:payload.recordedAt||new Date().toISOString()}));
 for(const listener of listeners.get(namespace)??[]){try{listener(rows);}catch{/* a display failure must not undo a durable save */}}
}
export function registrationHaptic(){
 try{if(typeof navigator!=="undefined"&&typeof navigator.vibrate==="function")navigator.vibrate(30);}catch{/* optional hardware capability */}
}
