import {useEffect,useRef,type ReactNode} from 'react';
export function Modal({className='',labelledBy,onDismiss,children}:{className?:string;labelledBy:string;onDismiss:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const el=ref.current;if(!el)return;
  const active=document.activeElement as HTMLElement|null;
  if(!el.open)el.showModal();
  return ()=>{if(el.open)el.close();if(active?.isConnected)active.focus({preventScroll:true});};
 },[]);
 return <dialog ref={ref} className={className} aria-labelledby={labelledBy} onCancel={e=>{e.preventDefault();onDismiss();}} onClick={e=>{if(e.target===e.currentTarget){const rect=e.currentTarget.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)onDismiss();}}}>{children}</dialog>;
}
