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

let soundContext:AudioContext|null=null;
export function choiceHaptic(){try{if(typeof navigator!=="undefined"&&typeof navigator.vibrate==="function")navigator.vibrate(8);}catch{}}
export async function prepareRegistrationSound(){try{if(typeof window==="undefined")return;const Audio=window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;if(typeof Audio!=="function")return;soundContext??=new Audio();if(soundContext.state!=="running")await soundContext.resume();}catch{}}
export function registrationSuccessSound(){try{if(!soundContext||soundContext.state!=="running")return;const c=soundContext,t=c.currentTime;const osc=c.createOscillator(),gain=c.createGain();osc.type="sine";osc.frequency.setValueAtTime(660,t);osc.frequency.setValueAtTime(880,t+.08);gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.08,t+.015);gain.gain.exponentialRampToValueAtTime(.0001,t+.16);osc.connect(gain);gain.connect(c.destination);osc.start(t);osc.stop(t+.18);osc.onended=()=>{osc.disconnect();gain.disconnect();};}catch{}}
