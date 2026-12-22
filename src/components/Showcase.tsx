import {useMemo} from 'react';
import {discover,showcase,type AlbumSummary,type Filters} from '../domain/engine';
import {pretty,type Model} from '../domain/exploration';
import {Cover} from './Cover';
export function Showcase({model,seed,onRegenerate,onRoute}:{model:Model;seed:string;onRegenerate:()=>void;onRoute:(f:Filters)=>void}){
 const routes=useMemo(()=>showcase(model.catalog,seed).map(m=>({...m,first:m.available&&m.filters?discover(model.catalog,{...m.filters,mode:'albums',sort:'random',limit:1,seed:seed+m.id}).items[0] as AlbumSummary:undefined})),[model,seed]);
 return <aside className="showcase-panel"><div className="panel-heading"><div><div className="eyebrow">VITRINA</div><h2>Rutas inesperadas</h2></div><button className="icon-button" aria-label="Regenerar sugerencias" title="Regenerar sugerencias" onClick={onRegenerate}>↻</button></div><div className="routes">
  {routes.map(m=>{
   const f=m.filters;
   let title=m.label,kind=m.label;
   if(m.id==='country'&&f?.countries?.[0]){title=pretty(model,'countries',f.countries[0]);kind='País inesperado';}
   if(m.id==='time'&&f?.decades?.[0]){title=pretty(model,'decades',String(f.decades[0]));kind='Viaje en el tiempo';}
   if(m.id==='culture'&&f?.genres?.[0]){title=pretty(model,'genres',f.genres[0]);kind='Exploración por género';}
   if(m.id==='hidden'){title='Fuera del radar';kind='Presencia baja revisada';}
   const first=m.first;
   return <button type="button" key={m.id} className="route" disabled={!m.available||!f} onClick={()=>f&&onRoute(f)} aria-label={kind+': '+title+', '+m.total+' álbumes'}><Cover key={first?.id??m.id} album={first} model={model}/><span><span className="route-label">{kind}</span><span className="route-name">{title}</span><span className="route-meta">{m.total} {m.total===1?'álbum':'álbumes'}</span></span><span className="route-arrow" aria-hidden="true">↗</span></button>;
  })}
 </div></aside>;
}
