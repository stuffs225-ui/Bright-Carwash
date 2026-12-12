"use client";

import { useEffect,useId,useRef,useState } from "react";
import {createPortal} from "react-dom";

export function Modal({
  title,
  onClose,
  children, dir="rtl", closeLabel="إغلاق",
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  dir?: "rtl"|"ltr";
  closeLabel?:string;
}) {
  const titleId=useId();
  const [mounted,setMounted]=useState(false);
  useEffect(()=>setMounted(true),[]);
  const dialogRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
   if(!mounted)return;
   const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
   const overflow=document.body.style.overflow;
   document.body.style.overflow="hidden";
   dialogRef.current?.focus({preventScroll:true});
   return()=>{document.body.style.overflow=overflow;previous?.focus({preventScroll:true});};
  },[mounted]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const dialog=dialogRef.current;
      // Native confirmation owns Escape/Tab while it is above this portal.
      if(document.querySelector("dialog[data-registration-confirm][open]"))return;
      if(!dialog?.getClientRects().length)return;
      const dialogs=document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if(dialogs[dialogs.length-1]!==dialog)return;
      if(e.key==="Escape"){onClose();return;}
      if(e.key==="Tab"){
       const nodes=Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')).filter(x=>x.getClientRects().length);
       if(!nodes.length){e.preventDefault();dialog.focus();return;}
       const first=nodes[0],last=nodes[nodes.length-1];
       if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog||!dialog.contains(document.activeElement))){e.preventDefault();last.focus();}
       else if(!e.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){e.preventDefault();first.focus();}
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if(!mounted)return null;
  return createPortal(
    <div
      className="modal show modern-sheet" dir={dir}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="modal-content">
        <button type="button" className="close-button" onClick={onClose} aria-label={closeLabel}>&times;</button>
        <h2 id={titleId} className="modern-sheet-title">{title}</h2>
        {children}
      </div>
    </div>,document.body
  );
}
