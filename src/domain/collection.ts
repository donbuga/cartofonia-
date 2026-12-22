import {useEffect,useState} from 'react';

export const COLLECTION_KEY='cartofonia.collections.v1';
const MAX_SAVED=5000;
const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
type SavedState={ids:string[];error:string};
export function parseCollection(raw:string|null):string[]{
 if(raw===null)return [];
 const data:unknown=JSON.parse(raw);
 if(!Array.isArray(data)||data.length>MAX_SAVED||!data.every(v=>typeof v==='string'&&idPattern.test(v)))throw Error('Bitácora inválida');
 return [...new Set(data)];
}
const unavailable='No pudimos acceder al almacenamiento de tu navegador. Los cambios solo durarán durante esta visita.';
function load():SavedState{
 try{return {ids:parseCollection(window.localStorage.getItem(COLLECTION_KEY)),error:''};}
 catch{return {ids:[],error:unavailable};}
}
export function useCollection(){
 const [saved,setSaved]=useState(load);
 useEffect(()=>{
  const sync=(e:StorageEvent)=>{
   if(e.key!==COLLECTION_KEY&&e.key!==null)return;
   try{setSaved({ids:parseCollection(e.key===null?null:e.newValue),error:''});}
   catch{setSaved(s=>({...s,error:unavailable}));}
  };
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[]);
 const toggle=(id:string)=>{
  if(!idPattern.test(id))return;
  const exists=saved.ids.includes(id);
  if(!exists&&saved.ids.length>=MAX_SAVED){setSaved(s=>({...s,error:'Tu bitácora alcanzó el límite de 5.000 álbumes. Elimina alguno para seguir guardando.'}));return;}
  const ids=exists?saved.ids.filter(v=>v!==id):[id,...saved.ids];
  try{window.localStorage.setItem(COLLECTION_KEY,JSON.stringify(ids));setSaved({ids,error:''});}
  catch{setSaved({ids,error:unavailable});}
 };
 return {...saved,toggle};
}
