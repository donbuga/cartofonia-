import {useMemo,useState} from 'react';
import {eligibleAlbums} from '../domain/engine';
import {dimensions,labels,notes,pretty,facetCounts,initialState,toFilters,type Model,type Selection,type Dimension} from '../domain/exploration';
import {Modal} from './Modal';
export function FilterBar({model,selection,onOpen,onRemove}:{model:Model;selection:Selection;onOpen:(k:Dimension)=>void;onRemove:(k:Dimension,v:string)=>void}){
 return <>
  <div className="filter-bar" aria-label="Filtros musicales">{dimensions.map(k=><button key={k} type="button" className={'filter-button'+(selection[k].length?' active':'')} onClick={()=>onOpen(k)}><span>{labels[k]} {selection[k].length>0&&<small>{selection[k].length}</small>}</span><span className="caret" aria-hidden="true">⌄</span></button>)}</div>
  <div className="chips" aria-live="polite">{dimensions.flatMap(k=>selection[k].map(v=><button key={k+v} type="button" className="chip" aria-label={'Quitar '+pretty(model,k,v)} onClick={()=>onRemove(k,v)}>{pretty(model,k,v)} ×</button>))}</div>
 </>;
}
const normalize=(s:string)=>s.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu,'');
export function FilterDialog({model,dimension,selection,onDismiss,onApply}:{model:Model;dimension:Dimension;selection:Selection;onDismiss:()=>void;onApply:(values:string[])=>void}){
 const [draft,setDraft]=useState<string[]>(selection[dimension]),[query,setQuery]=useState('');
 const counts=useMemo(()=>facetCounts(model,selection,dimension),[model,selection,dimension]);
 const preview=useMemo(()=>eligibleAlbums(model.catalog,toFilters(initialState({...selection,[dimension]:draft},'albums','discover','preview'))).length,[model,selection,dimension,draft]);
 const items=model.options[dimension].filter(v=>dimension!=='countries'||normalize(pretty(model,dimension,v)).includes(normalize(query)));
 return <Modal labelledBy="filter-title" className="filter-dialog" onDismiss={onDismiss}>
  <div className="dialog-head"><h2 id="filter-title">{labels[dimension]}</h2><button type="button" className="icon-button" aria-label="Cerrar filtros" onClick={onDismiss}>×</button></div>
  <p className="filter-note">{notes[dimension]} El número junto a cada opción indica sus coincidencias individuales con los demás filtros.</p>
  {dimension==='countries'&&<input type="search" placeholder="Filtrar países..." aria-label="Filtrar lista de países" value={query} onChange={e=>setQuery(e.target.value)}/>}
  <div className="filter-options">{items.map(v=><label key={v} className="option"><input type="checkbox" checked={draft.includes(v)} onChange={e=>setDraft(d=>e.target.checked?[...new Set([...d,v])]:d.filter(x=>x!==v))}/><span>{pretty(model,dimension,v)}</span><em aria-label={(counts.get(v)??0)+' álbumes'}>{counts.get(v)??0}</em></label>)}</div>
  {!items.length&&<p className="filter-note">No hay países que coincidan con ese nombre.</p>}
  <div className="filter-preview" aria-live="polite">{preview} {preview===1?'álbum coincide':'álbumes coinciden'} con esta selección</div>
  <div className="dialog-footer"><button type="button" className="text-button" onClick={()=>setDraft([])}>Limpiar selección</button><button type="button" className="primary" onClick={()=>onApply(draft)}>Ver resultados</button></div>
 </Modal>;
}
