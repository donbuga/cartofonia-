import {useEffect,useRef,type ReactNode} from 'react';
import {countriesOf,type Album,type Artist} from '../domain/engine';
import {countryName,formatGenre,langNames,notorietyNames,safeUrl,type Model} from '../domain/exploration';
import {Cover} from './Cover';
import {Modal} from './Modal';
import {AlbumCard} from './Results';
export type DetailView={type:'album';id:string}|{type:'artist';id:string}|{type:'about'};
function External({url,children,className}:{url:string;children:ReactNode;className?:string}){
 const safe=safeUrl(url);return safe?<a href={safe} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>:null;
}
function Meta({rows}:{rows:[string,string][]}){
 return <dl className="detail-meta">{rows.map(([k,v])=><div key={k} className="meta-row"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
function Block({title,children}:{title:string;children:ReactNode}){
 return <section className="detail-block"><h3>{title}</h3>{children}</section>;
}
function AlbumDetail({a,model,onArtist}:{a:Album;model:Model;onArtist:(id:string)=>void}){
 const countries=countriesOf(a,model.artists);
 const instrument=a.instrumental==='confirmed'?'Exclusivamente instrumental':a.instrumental==='not-instrumental'?'Contiene voz cantada':a.instrumental==='mixed'?'Mixto':'Sin confirmar';
 const q=encodeURIComponent(a.artistCredit+' '+a.title);
 const refs:[string,string][]=[['Ficha MusicBrainz',a.source],['Año / metadatos',a.dateSource],...a.genreEvidence.map(v=>['Evidencia de género',v] as [string,string]),...a.languageEvidence.map(v=>['Evidencia de idioma',v] as [string,string]),...a.instrumentalEvidence.map(v=>['Evidencia instrumental',v] as [string,string])];
 return <>
  <div className="detail-hero"><Cover key={a.id} model={model} album={a}/><div><div className="eyebrow">ÁLBUM</div><h2 id="detail-title">{a.title}</h2><p>{a.artistIds.map(id=>{const artist=model.artists.get(id);return artist?<button key={id} className="text-button detail-artist-link" onClick={()=>onArtist(id)}>{artist.name}</button>:null;})}{!a.artistIds.some(id=>model.artists.has(id))&&a.artistCredit}</p><p>{a.year??'Año desconocido'}</p></div></div>
  <Meta rows={[['Origen',countries?countries.map(v=>countryName(model,v)).join(', '):'No confirmado'],['Géneros',a.genres.map(formatGenre).join(', ')||'Sin confirmar'],['Idioma cantado',a.languages.map(l=>langNames[l]??l).join(', ')||'Sin confirmar'],['Instrumental',instrument],['Notoriedad (proxy)',a.artistIds.map(id=>notorietyNames[model.artists.get(id)?.notoriety??'unknown']).join(', ')]]}/>
  {a.enrichment?.albumTypeStatus==='primary-album-secondary-types-unverified'&&<p className="source-warning">Tipo primario álbum; subtipo y edición todavía no verificados.</p>}
  <Block title="Escuchar en otras plataformas"><div className="external-links">{a.links.map(l=><External key={l.url} url={l.url}>{l.platform} · {l.kind==='exact-album'?'Álbum (referencia)':'Enlace'} ↗</External>)}<External url={'https://open.spotify.com/search/'+q}>Buscar en Spotify ↗</External><External url={'https://www.youtube.com/results?search_query='+q+'%20album'}>Buscar en YouTube ↗</External></div><p>Cartofonía no aloja ni reproduce música. Los enlaces de búsqueda externos no garantizan disponibilidad.</p></Block>
  <Block title="Pistas">{a.tracks.length?<ol className="track-list">{a.tracks.map((t,i)=><li key={t.position+':'+i}>{t.title}{t.durationMs!=null&&<small>{Math.floor(t.durationMs/60000)}:{String(Math.floor(t.durationMs/1000)%60).padStart(2,'0')}</small>}</li>)}</ol>:<p>Lista de pistas todavía no documentada.</p>}</Block>
  <Block title="Fuentes y datos"><ul className="sources-list">{refs.map(([name,url],i)=><li key={name+i}><External url={url}>{name}</External></li>)}</ul>
   {!!a.enrichment?.languageCandidates?.length&&<p>Pistas de idioma no confirmadas: {[...new Set(a.enrichment.languageCandidates.map(c=>langNames[c.code]??c.code))].join(', ')}. No se usan al filtrar.</p>}
   {model.covers[a.id]&&<External className="inline-link" url={model.covers[a.id]}>Portada de edición, Cover Art Archive ↗</External>}
  </Block>
 </>;
}
function ArtistDetail({a,model,onAlbum}:{a:Artist;model:Model;onAlbum:(id:string)=>void}){
 const albums=model.catalog.albums.filter(x=>x.artistIds.includes(a.id)),sample=albums.find(x=>model.covers[x.id])??albums[0];
 return <><div className="detail-hero"><Cover key={sample?.id??a.id} model={model} album={sample}/><div><div className="eyebrow">ARTISTA</div><h2 id="detail-title">{a.name}</h2><p>{a.countries.map(v=>countryName(model,v)).join(', ')||'Origen no confirmado'} · {a.type}</p></div></div>
 <Meta rows={[['Origen',a.originStatus==='confirmed'?a.originEvidence:'Sin confirmar'],['Presencia digital',notorietyNames[a.notoriety]],['Oyentes',a.listenerCount==null?'Sin datos':a.listenerCount.toLocaleString('es-CL')+' en ListenBrainz'],['Álbumes en muestra',String(albums.length)]]}/>
 {a.notorietyReview&&<p className="source-warning">{a.notorietyReview.note}</p>}
 <Block title="Discografía en Cartofonía"><div className="detail-grid">{albums.map(album=><AlbumCard key={album.id} album={album} model={model} onOpen={()=>onAlbum(album.id)}/>)}</div></Block>
 <Block title="Fuentes"><ul className="sources-list"><li><External url={a.source}>MusicBrainz ↗</External></li>{a.originSources.map((u,i)=><li key={i}><External url={u}>Evidencia de origen ↗</External></li>)}{a.notorietyReview?.source&&<li><External url={a.notorietyReview.source}>Revisión de presencia ↗</External></li>}</ul></Block></>;
}
function About({model}:{model:Model}){
 const {stats}=model;
 return <div className="about"><h2 id="detail-title">Acerca de Cartofonía</h2><p>Un atlas musical para descubrir álbumes y artistas por países, décadas, géneros, idiomas y azar, sin reproducir audio ni ordenar por conveniencia comercial.</p>
 <h3>Cobertura del catálogo piloto</h3><p>{stats.albums} álbumes, {stats.artists} artistas, {stats.countries.length} países con catálogo. {stats.language} álbumes tienen idioma cantado documentado y {stats.instrumentalConfirmed} se clasifican como instrumentales. Los datos desconocidos no generan coincidencias con filtros positivos.</p>
 <p>Instantánea del catálogo: {model.catalog.date}. La presencia digital es experimental y no certifica fama.</p>
 <h3>Datos y licencias</h3><p>Cartografía de Natural Earth (dominio público). MusicBrainz, ListenBrainz y Wikidata aportan metadatos. Cover Art Archive se consulta remotamente; las portadas conservan sus derechos y pueden no estar disponibles.</p><div className="external-links">{[['MusicBrainz','https://musicbrainz.org/'],['ListenBrainz','https://listenbrainz.org/'],['Wikidata','https://www.wikidata.org/'],['Natural Earth','https://www.naturalearthdata.com/about/terms-of-use/'],['Cover Art Archive','https://coverartarchive.org/']].map(([t,u])=><External key={t} url={u}>{t} ↗</External>)}</div><p>Cartofonía v0.4 · MVP con catálogo piloto.</p></div>;
}
export function DetailDialog({model,view,canBack,onBack,onDismiss,onNavigate}:{model:Model;view:DetailView;canBack:boolean;onBack:()=>void;onDismiss:()=>void;onNavigate:(v:DetailView)=>void}){
 const top=useRef<HTMLDivElement>(null);useEffect(()=>{top.current?.closest('dialog')?.scrollTo?.(0,0);},[view]);
 const a=view.type==='album'?model.albums.get(view.id):undefined,artist=view.type==='artist'?model.artists.get(view.id):undefined;
 return <Modal labelledBy="detail-title" className="detail-dialog" onDismiss={onDismiss}><div className="detail-top" ref={top}>{canBack&&<button className="text-button" onClick={onBack}>← Volver</button>}<button className="icon-button close" aria-label="Cerrar ficha" onClick={onDismiss}>×</button></div>
  <div id="detail-body">{a?<AlbumDetail a={a} model={model} onArtist={id=>onNavigate({type:'artist',id})}/>:artist?<ArtistDetail a={artist} model={model} onAlbum={id=>onNavigate({type:'album',id})}/>:<About model={model}/>}</div>
 </Modal>;
}
