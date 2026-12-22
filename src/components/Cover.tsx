import {useState} from 'react';
import {hash,type AlbumSummary} from '../domain/engine';
import type {Model} from '../domain/exploration';
const palette=[['#cfd9cb','#4b6654'],['#e7d8bc','#a36d44'],['#d5dfde','#657c80'],['#ded2be','#7f6b51']];
export function Cover({album,model}:{album?:AlbumSummary;model:Model}){
 const url=album?model.covers[album.id]:undefined;
 const [status,setStatus]=useState<'pending'|'loaded'|'failed'>('pending');
 const [bg,ink]=palette[hash(album?.id??'cartofonia')%palette.length];
 return <div className="cover" aria-hidden="true">
  {status!=='loaded'&&<div className="fallback" style={{'--fallback-bg':bg,'--fallback-ink':ink} as React.CSSProperties}><span className="fallback-disc"/><span className="fallback-text">{url&&status==='pending'?'Cargando portada…':'Sin portada'}</span></div>}
  {url&&status!=='failed'&&<img alt="" src={url} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={status==='loaded'?'ready':''} onLoad={()=>setStatus('loaded')} onError={()=>setStatus('failed')}/>}
 </div>;
}
