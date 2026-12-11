// Stable IDs, not translated labels, are persisted. New tabs are appended once.
export function restoreTabOrder<T extends string>(defaults:readonly T[],stored:unknown):T[]{
 const order:T[]=[];
 if(Array.isArray(stored))for(const key of stored)if(typeof key==="string"&&defaults.includes(key as T)&&!order.includes(key as T))order.push(key as T);
 return [...order,...defaults.filter(key=>!order.includes(key))];
}
export function swapTabOrder<T extends string>(order:readonly T[],from:T,to:T):T[]{
 const a=order.indexOf(from),b=order.indexOf(to),next=[...order];
 if(a>=0&&b>=0&&a!==b)[next[a],next[b]]=[next[b],next[a]];
 return next;
}
