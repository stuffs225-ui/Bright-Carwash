"use client";
import {useEffect,useState} from "react";
import {CarRegistrationScreen} from "@/app/components/CarRegistrationScreen";
// Public, token-free build artifact; the capability is read only from the
// navigation fragment, not from the server, HTML cache or localStorage.
export default function WorkerApp(){
 const [token,setToken]=useState<string|null>(null);
 useEffect(()=>{
  const read=()=>{const value=window.location.hash.slice(1);setToken(/^[a-f0-9]{64}$/.test(value)?value:"");};
  read();window.addEventListener("hashchange",read);
  return()=>window.removeEventListener("hashchange",read);
 },[]);
 if(token===null)return null;
 if(!token)return <main className="worker-screen min-h-screen px-3 py-6 max-w-3xl mx-auto"><section className="card" role="alert">افتح رابط العامل الأصلي / Open your worker link.</section></main>;
 return <CarRegistrationScreen key={token} token={token}/>;
}
