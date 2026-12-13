export type WorkerPreferences={sound:boolean;sunlight:boolean;accent:"slate"|"teal"|"violet";large:boolean};
export const WORKER_PREFS_KEY="bright_worker_preferences_v1";
export const DEFAULT_WORKER_PREFS:WorkerPreferences={sound:true,sunlight:false,accent:"slate",large:false};
export function normalizeWorkerPreferences(value:unknown):WorkerPreferences{
 const p=value&&typeof value==="object"?value as Partial<WorkerPreferences>:{};
 return {sound:p.sound!==false,sunlight:p.sunlight===true,accent:p.accent==="teal"||p.accent==="violet"?p.accent:"slate",large:p.large===true};
}
export function readWorkerPreferences():WorkerPreferences{
 try{const raw=localStorage.getItem(WORKER_PREFS_KEY);return raw?normalizeWorkerPreferences(JSON.parse(raw)):normalizeWorkerPreferences({sunlight:localStorage.getItem("bright_sunlight_v1")==="1"});}catch{return {...DEFAULT_WORKER_PREFS};}
}
export function saveWorkerPreferences(p:WorkerPreferences){try{localStorage.setItem(WORKER_PREFS_KEY,JSON.stringify(normalizeWorkerPreferences(p)));return true;}catch{return false;}}
