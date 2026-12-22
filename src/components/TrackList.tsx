import type {Album,Track} from '../domain/engine';
import {safeUrl} from '../domain/exploration';
import {platformNames,searchUrl,type Platform} from '../domain/listening';

function PlatformIcon({platform}:{platform:'spotify'|'youtubeMusic'}){
 if(platform==='spotify')return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1ED760"/><path d="M6.1 9.4c4.1-1.1 8.6-.8 12 1.3M7.1 13c3.5-.9 7.4-.6 10.2 1.1M8.2 16.3c2.8-.7 5.7-.4 7.9.9" fill="none" stroke="#15251c" strokeWidth="1.65" strokeLinecap="round"/></svg>;
 return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#E52222"/><circle cx="12" cy="12" r="7" fill="none" stroke="#fff" strokeWidth="1.1"/><path d="m10.2 8.9 5.1 3.1-5.1 3.1z" fill="#fff"/></svg>;
}
function TrackSearch({platform,track,artist}:{platform:'spotify'|'youtubeMusic';track:Track;artist:string}){
 const name='Buscar '+track.title+' en '+platformNames[platform];
 return <a className={'track-search '+platform} href={searchUrl(platform,track.artistCredit||artist,track.title,'track')} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}><PlatformIcon platform={platform}/></a>;
}
const duration=(ms:number)=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
export function AlbumSearchLinks({album}:{album:Album}){
 const platforms:Platform[]=['spotify','youtube','youtubeMusic'];
 return <div className="external-links">{album.links.map(l=>{const href=safeUrl(l.url);return href?<a key={l.url} href={href} target="_blank" rel="noopener noreferrer">{l.platform} · {l.kind==='exact-album'?'Álbum (referencia)':'Enlace'} ↗</a>:null;})}{platforms.map(p=><a key={p} href={searchUrl(p,album.artistCredit,album.title,'album')} target="_blank" rel="noopener noreferrer">Buscar en {platformNames[p]} ↗</a>)}</div>;
}
export function TrackList({album}:{album:Album}){
 const discs=new Map<number,Track[]>();
 for(const track of album.tracks){const d=track.disc??1;const existing=discs.get(d)??[];existing.push(track);discs.set(d,existing);}
 if(!album.tracks.length)return <div className="track-list-empty"><p>Lista de canciones todavía no documentada.</p><a className="inline-link" href={'https://musicbrainz.org/release-group/'+album.id} target="_blank" rel="noopener noreferrer">Consultar ediciones en MusicBrainz ↗</a></div>;
 const source=album.trackSource?safeUrl(album.trackSource):null;
 const edition=album.trackEdition;
 return <div className="album-tracks">
  <p className="tracklist-summary">{album.tracks.length} {album.tracks.length===1?'canción':'canciones'}{edition?' · Edición '+(edition.date?edition.date:'sin fecha'):''}{source&&<> · <a href={source} target="_blank" rel="noopener noreferrer">{edition?.provider==='wikidata'?'Wikidata':edition?.dataset?'MusicBrainz (datos descargados)':edition?'MusicBrainz':'Fuente de la lista'} ↗</a></>}</p>
  {[...discs.entries()].sort(([a],[b])=>a-b).map(([disc,tracks])=><div className="track-disc" key={disc}>{discs.size>1&&<h4>Disco {disc}</h4>}
   <ol className="track-list" aria-label={discs.size>1?'Canciones del disco '+disc:'Canciones del álbum'}>{[...tracks].sort((a,b)=>a.position-b.position).map((t,i)=><li key={t.position+':'+i}>
    <span className="track-number" aria-hidden="true">{t.number??t.position}</span><span className="track-title">{t.title}</span>{t.durationMs!=null&&<span className="track-duration">{duration(t.durationMs)}</span>}
    <span className="track-actions"><TrackSearch platform="spotify" track={t} artist={album.artistCredit}/><TrackSearch platform="youtubeMusic" track={t} artist={album.artistCredit}/></span>
   </li>)}</ol>
  </div>)}
 </div>;
}
