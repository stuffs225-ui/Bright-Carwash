"use client";
import {memo,useEffect,useRef,useState} from "react";
export const CarPhotoThumbnail=memo(function CarPhotoThumbnail({id,available,localPhoto,fetchPhoto,label,active,revision}:{id:string;available:boolean;localPhoto?:string;fetchPhoto:(op:string,entryId:string)=>Promise<{url?:string}>;label:string;active:boolean;revision:number|string}){
 const [retry,setRetry]=useState(0),retried=useRef(false);
 const [url,setUrl]=useState(""),[visible,setVisible]=useState(false),ref=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  if(!active||!available||localPhoto)return;
  const el=ref.current;if(!el)return;
  if(typeof IntersectionObserver==="undefined"){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:"100px"});
  observer.observe(el);return()=>observer.disconnect();
 },[id,available,localPhoto,active]);
 useEffect(()=>{retried.current=false;},[id,revision]);
 useEffect(()=>{
  setUrl("");if(!active||!visible||!available||localPhoto)return;let alive=true;
  void fetchPhoto("photo",id).then(result=>{if(alive&&typeof result.url==="string"&&result.url.startsWith("https://"))setUrl(result.url);}).catch(()=>{});
  return()=>{alive=false;};
 },[id,available,localPhoto,visible,fetchPhoto,active,revision,retry]);
 return <span ref={ref} className="flex items-center justify-center" style={{width:60,height:52}}>
  {localPhoto||url?<img data-testid="car-photo-thumbnail" src={localPhoto||url} alt={label} referrerPolicy="no-referrer" onError={()=>{setUrl("");if(!localPhoto&&!retried.current){retried.current=true;setRetry(n=>n+1);}}} style={{width:60,height:52,objectFit:"cover",borderRadius:9}}/>:<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h4l2-3h4l2 3h4v14H4z"/><circle cx="12" cy="13" r="4"/>{available&&<path d="m17 4 2 2 3-4"/>}</svg>}
 </span>;
});
