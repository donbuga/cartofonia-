import {useCallback,useEffect,useMemo,useReducer,useRef,useState} from 'react';
import {loadDataset,type Dataset,type IndexedDataset} from './data/catalog';
import {eligibleAlbums,orderResults,pageResults,type AlbumSummary,type ArtistSummary} from './domain/engine';
import {makeModel,newSeed,parseQuery,parseDetailQuery,detailQuery,pickUnseen,randomIndex,reducer,resultLabel,serializeQuery,selectionFromFilters,toFilters,PAGE_SIZE,type Dimension,type Model} from './domain/exploration';
import {AtlasMap} from './components/AtlasMap';
import {Showcase} from './components/Showcase';
import {FilterBar,FilterDialog} from './components/Filters';
import {Results} from './components/Results';
import {DetailDialog,type DetailView,BookmarkIcon} from './components/Detail';
import {useCollection} from './domain/collection';
function scrollResults(){document.getElementById('explorar')?.scrollIntoView({block:'start',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
function Brand(){return <a className="brand" href="#inicio" aria-label="Cartofonía, inicio"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>Cartofonía<span className="brand-dot">.</span></span></a>}
export function AtlasApp({model}:{model:Model}){
 const [state,dispatch]=useReducer(reducer,model,m=>parseQuery(window.location.search,m));
 const [routeSeed,setRouteSeed]=useState(newSeed),[filter,setFilter]=useState<Dimension|null>(null),[views,setViews]=useState<DetailView[]>(()=>{const linked=parseDetailQuery(window.location.search);return linked?[linked]:[];});
 const seenRandom=useRef({albums:new Set<string>(),artists:new Set<string>()});
 const current=views.at(-1);
 const collection=useCollection();
 const lastQuery=useRef(window.location.search);
 const pool=useMemo(()=>eligibleAlbums(model.catalog,toFilters(state)),[model,state.selection]);
 const ordered=useMemo(()=>orderResults(model.catalog,toFilters(state),pool),[model,pool,state.mode,state.sort,state.seed]);
 const result=useMemo(()=>pageResults(ordered,state.offset,PAGE_SIZE),[ordered,state.offset]);
 const artistSamples=useMemo(()=>{
  const map=new Map<string,AlbumSummary>();
  for(const a of pool)for(const id of a.artistIds){const old=map.get(id);if(!old||(!model.covers[old.id]&&model.covers[a.id]))map.set(id,a);}
  return map;
 },[model,pool]);
 const open=(v:DetailView)=>setViews([v]);
 const openAlbum=(a:AlbumSummary)=>open({type:'album',id:a.id}); const openArtist=(a:ArtistSummary)=>open({type:'artist',id:a.id});
 const openAbout=()=>open({type:'about'});
 useEffect(()=>{
  if(window.location.protocol==='file:')return;
  const linked=current?.type==='album'||current?.type==='artist'?current:undefined;
  const url=window.location.pathname+detailQuery(serializeQuery(state),linked)+window.location.hash;
  if(url!==window.location.pathname+window.location.search+window.location.hash)window.history.replaceState(null,'',url);
  lastQuery.current=window.location.search;
 },[state,current]);
 useEffect(()=>{
  const restore=()=>{if(window.location.search===lastQuery.current)return;lastQuery.current=window.location.search;dispatch({type:'restore',state:parseQuery(window.location.search,model)});setFilter(null);const linked=parseDetailQuery(window.location.search);setViews(linked?[linked]:[]);};
  window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);
 },[model]);
 function random(global:boolean){
  const eligible=global?model.catalog.albums:pool;
  if(state.mode==='albums'){
   const picked=pickUnseen(eligible,a=>a.id,seenRandom.current.albums,randomIndex);
   if(picked)openAlbum(picked);
  }else{
   const ids=new Set(eligible.flatMap(a=>a.artistIds)),artists=[...ids].flatMap(id=>{const a=model.artists.get(id);return a?[a]:[];});
   const picked=pickUnseen(artists,a=>a.id,seenRandom.current.artists,randomIndex);
   if(picked)openArtist(picked);
  }
 }
 return <>
  <header className="masthead"><div className="header-inner"><Brand/><nav aria-label="Principal"><a href="#explorar" className="active">Explorar</a><button className="text-button" onClick={openAbout}>Acerca del atlas</button></nav><div className="header-actions"><button className="outline collection-button" aria-label={'Mi bitácora, '+collection.ids.length+(collection.ids.length===1?' álbum guardado':' álbumes guardados')} title="Mi bitácora" onClick={()=>open({type:'collection'})}><BookmarkIcon filled={collection.ids.length>0}/><span className="collection-label">Bitácora</span>{collection.ids.length>0&&<span className="collection-count">{collection.ids.length}</span>}</button><button className="primary surprise-button" aria-label="Sorpréndeme" title="Sorpréndeme" onClick={()=>random(true)}><span className="shuffle-icon" aria-hidden="true">⤨</span><span className="surprise-label">Sorpréndeme</span></button></div></div></header>
  <main id="inicio" className="container">
   <section className="intro"><div><div className="eyebrow"><span/> ATLAS MUSICAL</div><h1>El mundo suena distinto.</h1><p>Descubre música por lugar, época y sonido. Sin recomendaciones comerciales.</p></div><div className="atlas-index"><span>CATÁLOGO MUSICAL</span><div><strong>{model.stats.albums}</strong><small>álbumes</small><strong>{model.stats.countries.length}</strong><small>países</small></div></div></section>
   <section className="atlas" aria-label="Mapa y sugerencias"><AtlasMap model={model} selected={state.selection.countries} resultLabel={resultLabel(result.total,result.mode)} onCountry={code=>dispatch({type:'toggle',key:'countries',value:code})} onClear={()=>dispatch({type:'set',key:'countries',values:[]})} onList={()=>setFilter('countries')} onResults={scrollResults}/>
    <Showcase model={model} seed={routeSeed} onRegenerate={()=>setRouteSeed(newSeed())} onRoute={f=>{dispatch({type:'replace',selection:selectionFromFilters(f)});scrollResults();}}/>
   </section>
   <section id="explorar" className="explore"><div className="explore-head"><h2>Explorar el catálogo</h2><button className="text-button" onClick={()=>dispatch({type:'clear'})}>Limpiar filtros</button></div>
    <FilterBar model={model} selection={state.selection} onOpen={setFilter} onRemove={(key,value)=>dispatch({type:'toggle',key,value})}/>
    <Results samples={artistSamples} model={model} state={state} result={result} onMode={mode=>dispatch({type:'mode',mode})} onSort={sort=>dispatch({type:'sort',sort})} onRandom={()=>random(false)} onAlbum={openAlbum} onArtist={openArtist} onClear={()=>dispatch({type:'clear'})} onPage={offset=>{dispatch({type:'page',offset});scrollResults();}}/>
   </section>
  </main>
  <footer className="footer"><div><a href="#inicio" className="footer-brand">Cartofonía.</a><p>Descubrir, no reproducir.</p></div><span>Cartofonía v0.6.10 · Catálogo en expansión</span><button className="text-button" onClick={openAbout}>Fuentes y cobertura</button></footer>
  {filter&&<FilterDialog key={filter} model={model} dimension={filter} selection={state.selection} onDismiss={()=>setFilter(null)} onApply={values=>{dispatch({type:'set',key:filter,values});setFilter(null);scrollResults();}}/>}
  {current&&<DetailDialog model={model} view={current} canBack={views.length>1} onBack={()=>setViews(v=>v.slice(0,-1))} onDismiss={()=>setViews([])} onNavigate={v=>setViews(s=>[...s,v])} collection={collection}/>}
 </>;
}
type LoadState={kind:'loading'}|{kind:'error';message:string}|{kind:'ready';model:Model};
export function App({initialData}:{initialData?:Dataset|IndexedDataset}={}){
 const [attempt,retry]=useState(0);
 const [status,setStatus]=useState<LoadState>(()=>initialData?{kind:'ready',model:makeModel(initialData)}:{kind:'loading'});
 useEffect(()=>{
  if(initialData)return;
  const controller=new AbortController();let alive=true;
  loadDataset(controller.signal).then(data=>{if(alive)setStatus({kind:'ready',model:makeModel(data)});}).catch(err=>{if(alive&&!controller.signal.aborted)setStatus({kind:'error',message:err instanceof Error?err.message:'No se pudo cargar el catálogo.'});});
  return()=>{alive=false;controller.abort();};
 },[attempt,initialData]);
 const handleRetry=useCallback(()=>{setStatus({kind:'loading'});retry(n=>n+1);},[]);
 if(status.kind==='ready')return <AtlasApp model={status.model}/>;
 return <><header className="masthead"><div className="header-inner"><Brand/></div></header><main className="container loading-container"><div role={status.kind==='error'?'alert':'status'} className="empty">
  {status.kind==='error'?<><h2>No pudimos cargar el atlas</h2><p>{status.message}</p><button className="primary" onClick={handleRetry}>Reintentar</button></>:<><h2>Cargando el atlas musical…</h2><p>Preparando el mapa y el catálogo.</p></>}
 </div></main></>;
}
