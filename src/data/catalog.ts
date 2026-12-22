import {coverage,type Catalog,type CatalogIndex,type Album,type Artist,type AlbumSummary,type ArtistSummary} from '../domain/engine';
import {projectAlbum,projectArtist,shardOf,snapshotPath,decodeIndex} from './projection.mjs';
export type GeoCountry={code:string;name:string;region:string;path:string;anchor:[number,number]};
export type Geography={countries:GeoCountry[];graticule:string[];extraCountryCodes?:string[];source:string};
export type Dataset={catalog:Catalog;map:Geography;covers:Record<string,string>};
export type Details={peekAlbum:(id:string)=>Album|undefined;peekArtist:(id:string)=>Artist|undefined;album:(id:string)=>Promise<Album>;artist:(id:string)=>Promise<Artist>};
export type IndexedDataset={catalog:CatalogIndex;map:Geography;covers:Record<string,string>;details:Details;snapshotId:string};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function validateCatalog(c:Catalog):Catalog {
 if(c.schemaVersion!==1||!Array.isArray(c.artists)||!Array.isArray(c.albums))throw Error('El formato del catálogo no es compatible.');
 const artists=new Set<string>(),albums=new Set<string>();
 for(const a of c.artists){
  if(!uuid.test(a.id)||artists.has(a.id)||!a.name)throw Error('Identidad artística inválida.');
  artists.add(a.id);
  if(a.originStatus==='confirmed'&&(!a.countries.length||!a.originSources.length||a.countries.some(v=>!/^[A-Z]{2}$/.test(v))))throw Error('Origen confirmado sin evidencia.');
  if(a.listenerCount!==null&&(!Number.isInteger(a.listenerCount)||a.listenerCount<0||!a.popularitySource))throw Error('Métrica sin fuente.');
  if(a.notoriety!=='unknown'&&a.listenerCount===null)throw Error('Notoriedad sin métrica.');
 }
 for(const a of c.albums){
  if(!uuid.test(a.id)||albums.has(a.id)||!a.title||!a.artistIds.length)throw Error('Grupo de lanzamiento inválido.');
  albums.add(a.id);
  if(a.creditsComplete&&a.artistIds.some(id=>!artists.has(id)))throw Error('Créditos incompletos.');
  if(a.year!==null&&(!Number.isInteger(a.year)||a.year<1000||a.year>2100))throw Error('Año inválido.');
  if(a.instrumental==='confirmed'&&(!a.instrumentalEvidence.length||a.languages.length))throw Error('Instrumental sin evidencia.');
  if(a.genres.length&&!a.genreEvidence.length||a.languages.length&&!a.languageEvidence.length)throw Error('Metadato sin procedencia.');
  if(a.links.some(l=>!l.url.startsWith('https://')))throw Error('Enlace inseguro.');
 }
 return c;
}
export function validateGeography(m:Geography):Geography{
 if(!Array.isArray(m.countries)||!Array.isArray(m.graticule)||m.countries.some(c=>!c.code||!c.name||typeof c.path!=='string'||!Array.isArray(c.anchor)||c.anchor.length!==2||c.anchor.some(v=>!Number.isFinite(v))))throw Error('Formato cartográfico inválido.');
 return m;
}
export function coverRefs(raw:Record<string,string>):Record<string,string>{
 return Object.fromEntries(Object.entries(raw).filter(([id,url])=>uuid.test(id)&&/^https:\/\/coverartarchive\.org\/release\/[0-9a-f-]{36}\/front-250$/i.test(url)));
}
const snapshotHash=/^[a-f0-9]{64}$/;
type Manifest={schemaVersion:2;snapshotId:string;coverage:{artists:number;albums:number;countries:number;albumCountry:number;tracklists:number;tracks:number}};
type IndexEnvelope={schemaVersion:2;snapshotId:string;catalog:CatalogIndex;covers:Record<string,string>};
const validText=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0;
const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(validText);
const https=(s:unknown)=>{try{return typeof s==='string'&&new URL(s).protocol==='https:';}catch{return false;}};
const sources=(v:unknown)=>Array.isArray(v)&&v.every(https);
const assure=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const validateManifest=(m:Manifest)=>{
 assure(m?.schemaVersion===2&&snapshotHash.test(m.snapshotId)&&m.coverage&&['artists','albums','countries','albumCountry','tracklists','tracks'].every(k=>Number.isInteger(m.coverage[k as keyof Manifest['coverage']])&&m.coverage[k as keyof Manifest['coverage']]>=0),'Versión del catálogo no compatible. Recarga la página.');
 return m;
};
export function validateIndex(envelope:IndexEnvelope,manifest:Manifest):IndexEnvelope{
 assure(envelope?.schemaVersion===2&&envelope.snapshotId===manifest.snapshotId,'El índice pertenece a otra versión. Recarga la página.');
 const c=envelope.catalog;
 assure(c?.schemaVersion===2&&validText(c.date)&&validText(c.kind)&&validText(c.licenseNote)&&Array.isArray(c.artists)&&Array.isArray(c.albums),'Índice del atlas inválido.');
 const artists=new Set<string>(),albums=new Set<string>();
 for(const a of c.artists){
  assure(uuid.test(a.id)&&!artists.has(a.id)&&validText(a.name)&&validText(a.type)&&strings(a.countries)&&a.countries.every(v=>/^[A-Z]{2}$/.test(v))&&['confirmed','ambiguous','unknown'].includes(a.originStatus)&&!(a.originStatus==='confirmed'&&!a.countries.length),'Artista inválido en índice.');
  assure(a.listenerCount===null||(Number.isInteger(a.listenerCount)&&a.listenerCount>=0),'Métrica inválida en índice.');
  assure(['recognized','intermediate','little-known','underground','unknown'].includes(a.notoriety)&&(a.notoriety==='unknown'||a.listenerCount!==null),'Notoriedad inválida en índice.');
  artists.add(a.id);
 }
 for(const a of c.albums){
  assure(uuid.test(a.id)&&!albums.has(a.id)&&validText(a.title)&&validText(a.artistCredit)&&strings(a.artistIds)&&a.artistIds.length>0&&a.artistIds.every(id=>uuid.test(id))&&new Set(a.artistIds).size===a.artistIds.length&&typeof a.creditsComplete==='boolean'&&(!a.creditsComplete||a.artistIds.every(id=>artists.has(id))),'Álbum o créditos inválidos en índice.');
  assure(a.year===null||(Number.isInteger(a.year)&&a.year>=1000&&a.year<=2100),'Año inválido en índice.');
  assure(strings(a.genres)&&strings(a.languages)&&['confirmed','not-instrumental','mixed','unknown'].includes(a.instrumental)&&!(a.instrumental==='confirmed'&&a.languages.length)&&typeof a.hasTracklist==='boolean'&&typeof a.hasExactAlbumLink==='boolean','Metadatos inválidos en índice.');
  albums.add(a.id);
 }
 assure(envelope.covers&&typeof envelope.covers==='object'&&!Array.isArray(envelope.covers),'Portadas inválidas.');
 const covers=coverRefs(envelope.covers);
 assure(Object.keys(covers).length===Object.keys(envelope.covers).length&&Object.keys(covers).every(id=>albums.has(id)),'Referencia de portada inválida.');
 const cov=coverage(c);
 assure(cov.albums===manifest.coverage.albums&&cov.artists===manifest.coverage.artists&&cov.albumCountry===manifest.coverage.albumCountry&&cov.countries.length===manifest.coverage.countries&&cov.tracklists===manifest.coverage.tracklists,'Cobertura del índice incoherente.');
 return envelope;
}
export function memoryDetails(c:Catalog):Details{
 const albums=new Map(c.albums.map(a=>[a.id,a])),artists=new Map(c.artists.map(a=>[a.id,a]));
 const required=<T,>(value:T|undefined):T=>{if(!value)throw Error('Ficha no localizada.');return value;};
 return {peekAlbum:id=>albums.get(id),peekArtist:id=>artists.get(id),album:async id=>required(albums.get(id)),artist:async id=>required(artists.get(id))};
}
async function loadJson<T>(path:string,fetcher:typeof fetch,signal?:AbortSignal,cache?:RequestCache):Promise<T>{
 const response=await fetcher(import.meta.env.BASE_URL+'data/'+path,{signal,cache});
 if(!response.ok)throw Error(response.status===404&&path.startsWith('v2/')?'La ficha o el índice ya no está disponible para esta versión. Recarga la página para actualizar el catálogo.':'No se pudo cargar los datos (HTTP '+response.status+').');
 return await response.json() as T;
}
type Kind='albums'|'artists';
type DetailRecord=Album|Artist;
type Shard={schemaVersion:2;snapshotId:string;kind:Kind;prefix:string;items:DetailRecord[]};
function verifyAlbumDetail(a:Album,expected:AlbumSummary){
 assure(same(projectAlbum(a),expected)&&sources(a.genreEvidence)&&sources(a.languageEvidence)&&sources(a.instrumentalEvidence)&&(!a.genres.length||a.genreEvidence.length)&&(!a.languages.length||a.languageEvidence.length)&&(a.instrumental!=='confirmed'||a.instrumentalEvidence.length)&&https(a.source)&&(a.year===null||https(a.dateSource))&&Array.isArray(a.links)&&a.links.every(l=>https(l.url))&&Array.isArray(a.tracks),'Ficha de álbum incoherente con el índice.');
 if(a.tracks.length){
  assure(https(a.trackSource),'Lista de canciones sin fuente.');
  const positions=new Set<string>();
  for(const t of a.tracks){const key=(t.disc??1)+':'+t.position;assure(Number.isInteger(t.position)&&t.position>0&&validText(t.title)&&(t.disc===undefined||(Number.isInteger(t.disc)&&t.disc>0))&&!positions.has(key),'Pista inválida.');positions.add(key);}
 }
 if(a.trackEdition)assure(uuid.test(a.trackEdition.releaseId)&&(a.trackEdition.provider==='wikidata'?(/^Q[1-9]\d*$/.test(a.trackEdition.wikidataId??'')&&a.acquisition?.officialReleaseId===a.trackEdition.releaseId&&a.trackSource==='https://www.wikidata.org/wiki/'+a.trackEdition.wikidataId&&a.tracks.every((t,i)=>t.position===i+1&&t.disc===undefined)):(!a.trackEdition.provider&&a.trackSource==='https://musicbrainz.org/release/'+a.trackEdition.releaseId)),'Edición de canciones incoherente.');
 if(a.trackEdition?.dataset){const d=a.trackEdition.dataset;assure(!a.trackEdition.provider&&/^https:\/\/data\.metabrainz\.org\/pub\/musicbrainz\/data\/json-dumps\/\d{8}-\d{6}\/release\.tar\.xz$/.test(d.source)&&(['prefix','full'].includes(d.mode)||(d.mode==='blocks'&&snapshotHash.test(d.indexSha256??'')&&Number.isSafeInteger(d.firstBlock)&&Number.isSafeInteger(d.endBlock)&&(d.firstBlock??-1)>=0&&(d.endBlock??-1)>(d.firstBlock??-1)))&&snapshotHash.test(d.sha256),'Procedencia de descarga inválida.');}
 if(a.acquisition)assure(a.acquisition.primaryType==='Album'&&uuid.test(a.acquisition.officialReleaseId)&&a.acquisition.officialReleaseSource==='https://musicbrainz.org/release/'+a.acquisition.officialReleaseId&&strings(a.acquisition.secondaryTypes),'Edición oficial inválida.');
}
function verifyArtistDetail(a:Artist,expected:ArtistSummary){
 assure(same(projectArtist(a),expected)&&https(a.source)&&sources(a.originSources)&&(a.originStatus!=='confirmed'||(a.originSources.length&&validText(a.originEvidence)))&&(a.listenerCount===null||https(a.popularitySource)),'Ficha de artista incoherente con el índice.');
}
export function remoteDetails(snapshotId:string,catalog:CatalogIndex,fetcher:typeof fetch=fetch,maxShards=24):Details{
 assure(snapshotHash.test(snapshotId)&&Number.isInteger(maxShards)&&maxShards>0,'Configuración de fichas inválida.');
 const groups={albums:new Map<string,Map<string,AlbumSummary>>(),artists:new Map<string,Map<string,ArtistSummary>>()};
 for(const row of catalog.albums){const prefix=shardOf(row.id);const g=groups.albums.get(prefix)??new Map<string,AlbumSummary>();g.set(row.id,row);groups.albums.set(prefix,g);}
 for(const row of catalog.artists){const prefix=shardOf(row.id);const g=groups.artists.get(prefix)??new Map<string,ArtistSummary>();g.set(row.id,row);groups.artists.set(prefix,g);}
 const cache=new Map<string,Map<string,DetailRecord>>(),pending=new Map<string,Promise<Map<string,DetailRecord>>>();
 const key=(kind:Kind,id:string)=>kind+'/'+shardOf(id);
 function peek(kind:Kind,id:string){
  const k=key(kind,id),v=cache.get(k);if(!v)return;
  cache.delete(k);cache.set(k,v);
  return v.get(id);
 }
 async function get(kind:Kind,id:string):Promise<DetailRecord>{
  const prefix=shardOf(id),k=key(kind,id),expected=groups[kind].get(prefix);
  if(!uuid.test(id)||!expected?.has(id))throw Error('Ficha no localizada en el catálogo.');
  const cached=peek(kind,id);if(cached)return cached;
  let request=pending.get(k);
  if(!request){
   const signal=typeof AbortSignal.timeout==='function'?AbortSignal.timeout(20000):undefined;
   request=(async()=>{
    const shard=await loadJson<Shard>(snapshotPath(snapshotId)+'/'+k+'.json',fetcher,signal);
    assure(shard?.schemaVersion===2&&shard.snapshotId===snapshotId&&shard.kind===kind&&shard.prefix===prefix&&Array.isArray(shard.items)&&shard.items.length===expected.size,'Detalle de otra versión o fragmento incompleto. Recarga la página.');
    const items=new Map<string,DetailRecord>();
    for(const row of shard.items){
     const e=expected.get(row.id);assure(e&&!items.has(row.id),'Identidad duplicada o no solicitada en la ficha.');
     if(kind==='albums')verifyAlbumDetail(row as Album,e as AlbumSummary);else verifyArtistDetail(row as Artist,e as ArtistSummary);
     items.set(row.id,row);
    }
    cache.set(k,items);
    while(cache.size>maxShards){const oldest=cache.keys().next().value;if(oldest===undefined)break;cache.delete(oldest);}
    return items;
   })().finally(()=>pending.delete(k));
   pending.set(k,request);
  }
  const items=await request,row=items.get(id);
  if(!row)throw Error('Ficha ausente del fragmento.');return row;
 }
 return {peekAlbum:id=>peek('albums',id) as Album|undefined,peekArtist:id=>peek('artists',id) as Artist|undefined,album:id=>get('albums',id) as Promise<Album>,artist:id=>get('artists',id) as Promise<Artist>};
}
export async function loadDataset(signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<IndexedDataset>{
 const [manifest,map]=await Promise.all([loadJson<Manifest>('snapshot.json',fetcher,signal,'no-cache').then(validateManifest),loadJson<Geography>('map.json',fetcher,signal)]);
 const data=validateIndex(decodeIndex(await loadJson<unknown>(snapshotPath(manifest.snapshotId)+'/index.json',fetcher,signal)),manifest);
 return {catalog:data.catalog,map:validateGeography(map),covers:data.covers,details:remoteDetails(manifest.snapshotId,data.catalog,fetcher),snapshotId:manifest.snapshotId};
}
