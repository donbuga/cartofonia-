import type {Album,Artist} from '../domain/engine';
import {discover} from '../domain/engine';
import {countryName,eligibleArtistAlbums,PAGE_SIZE,resultLabel,type ExploreState,type Mode,type Model,type Sort} from '../domain/exploration';
import {Cover} from './Cover';
export function AlbumCard({album,model,onOpen}:{album:Album;model:Model;onOpen:(a:Album)=>void}){
 return <button className="album-card" type="button" onClick={()=>onOpen(album)} aria-label={album.title+', '+album.artistCredit}><Cover key={album.id} album={album} model={model}/><span className="album-title">{album.title}</span><span className="album-artist">{album.artistCredit}</span></button>;
}
type Result=ReturnType<typeof discover>;
interface Props{model:Model;state:ExploreState;result:Result;onMode:(m:Mode)=>void;onSort:(s:Sort)=>void;onRandom:()=>void;onAlbum:(a:Album)=>void;onArtist:(a:Artist)=>void;onClear:()=>void;onPage:(offset:number)=>void}
export function Results({model,state,result,onMode,onSort,onRandom,onAlbum,onArtist,onClear,onPage}:Props){
 return <>
  <div className="results-head"><div className="result-left"><div className="segmented" role="group" aria-label="Tipo de resultado"><button type="button" aria-pressed={state.mode==='albums'} onClick={()=>onMode('albums')}>Álbumes</button><button type="button" aria-pressed={state.mode==='artists'} onClick={()=>onMode('artists')}>Artistas</button></div><span id="results-count" role="status" aria-live="polite">{resultLabel(result.total,result.mode)}</span></div>
   <div className="result-right"><button type="button" className="outline compact" disabled={!result.total} onClick={onRandom}>⤨ Azar con filtros</button><label className="sort"><span>Orden</span><select aria-label="Orden de resultados" value={state.sort} onChange={e=>onSort(e.target.value as Sort)}><option value="discover">Descubrimiento</option><option value="year">Año</option><option value="alpha">Alfabético</option><option value="least-known">Menos oyentes (proxy)</option><option value="random">Aleatorio</option></select></label></div>
  </div>
  <div className="grid" id="results">{result.mode==='albums'?result.items.map(a=><AlbumCard key={a.id} album={a} model={model} onOpen={onAlbum}/>):result.items.map(item=>{
    const a=item.artist,albums=eligibleArtistAlbums(model.catalog,state,a.id),sample=albums.find(x=>model.covers[x.id])??albums[0];
    return <button type="button" className="album-card" key={a.id} onClick={()=>onArtist(a)} aria-label={a.name}><Cover key={sample?.id??a.id} model={model} album={sample}/><span className="album-title">{a.name}</span><span className="album-artist">{item.matchingAlbums} {item.matchingAlbums===1?'álbum':'álbumes'} · {a.countries.map(v=>countryName(model,v)).join(', ')||'Origen sin confirmar'}</span></button>;
  })}</div>
  {!result.total?<div className="empty"><h3>No encontramos coincidencias</h3><p>El catálogo piloto aún tiene cobertura limitada. Prueba quitando algún filtro; nunca buscaremos fuera de tus criterios.</p><button type="button" className="outline" onClick={onClear}>Restablecer filtros</button></div>:<div className="pagination"><button type="button" className="outline" aria-label="Página anterior" disabled={state.offset<=0} onClick={()=>onPage(Math.max(0,state.offset-PAGE_SIZE))}>← Anterior</button><span>Página {Math.floor(state.offset/PAGE_SIZE)+1} de {Math.max(1,Math.ceil(result.total/PAGE_SIZE))}</span><button type="button" className="outline" aria-label="Página siguiente" disabled={state.offset+PAGE_SIZE>=result.total} onClick={()=>onPage(state.offset+PAGE_SIZE)}>Siguiente →</button></div>}
 </>;
}
