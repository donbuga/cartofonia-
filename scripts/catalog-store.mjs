import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,rename,rm,mkdtemp} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';

export const MBID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const prefixes='0123456789abcdef'.split('');
const states=new Set(['pending','done','retry','review','not-found','blocked']);
const legacy=new Set(['705e96ab-3515-37d1-b3ce-629edc53ee16','2cb9b638-c7da-3896-92bc-5a1b4760a2eb']);
const ensure=(v,m)=>{if(!v)throw Error(m);};
const text=v=>typeof v==='string'&&v.trim().length>0;
const https=v=>{try{return new URL(v).protocol==='https:';}catch{return false;}};
const positive=v=>Number.isInteger(v)&&v>0;
const strings=v=>Array.isArray(v)&&v.every(text);
const sources=v=>Array.isArray(v)&&v.every(https);
const when=v=>v===null||(typeof v==='string'&&Number.isFinite(Date.parse(v)));
export const sha256=v=>createHash('sha256').update(v).digest('hex');
// Stable hashes do not depend on object key insertion order.
export const canonical=v=>JSON.stringify(v,(_key,val)=>val&&typeof val==='object'&&!Array.isArray(val)?Object.fromEntries(Object.keys(val).sort().map(k=>[k,val[k]])):val);
const json=v=>JSON.stringify(v,null,2)+'\n';
const hashObject=v=>sha256(canonical(v));
export const trackData=a=>Object.fromEntries(['tracks','trackSource','trackEdition'].filter(k=>Object.hasOwn(a,k)).map(k=>[k,a[k]]));
export const albumCore=a=>Object.fromEntries(Object.entries(a).filter(([k])=>!['tracks','trackSource','trackEdition'].includes(k)));

export const DUMP_SOURCE=/^https:\/\/data\.metabrainz\.org\/pub\/musicbrainz\/data\/json-dumps\/\d{8}-\d{6}\/release\.tar\.xz$/;
export const ARTIST_DUMP_SOURCE=/^https:\/\/data\.metabrainz\.org\/pub\/musicbrainz\/data\/json-dumps\/\d{8}-\d{6}\/artist\.tar\.xz$/;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0;
export function validBulkCursor(c,source=DUMP_SOURCE){
 return c&&source.test(c.source)&&digest(c.indexSha256)&&nonnegative(c.fileSize)&&c.fileSize>24&&positive(c.totalBlocks)&&c.totalBlocks<=500000&&nonnegative(c.memberStart)&&nonnegative(c.memberEnd)&&c.memberEnd>c.memberStart&&nonnegative(c.nextBlock)&&c.nextBlock<=c.totalBlocks&&typeof c.complete==='boolean'&&(c.nextBlock<c.totalBlocks||c.complete);
}
export function validDataset(d){
 return d&&DUMP_SOURCE.test(d.source)&&digest(d.sha256)&&(['prefix','full'].includes(d.mode)||(d.mode==='blocks'&&digest(d.indexSha256)&&nonnegative(d.firstBlock)&&nonnegative(d.endBlock)&&d.endBlock>d.firstBlock));
}

export function validateTrackData(a){
 ensure(Array.isArray(a.tracks),'Pistas inválidas: '+a.id);
 if(!a.tracks.length){ensure(!a.trackEdition&&!a.trackSource,'Fuente de pistas sin lista: '+a.id);return;}
 ensure(https(a.trackSource),'Lista sin fuente HTTPS: '+a.id);
 if(a.trackEdition){
  const e=a.trackEdition;
  const wd=e.provider==='wikidata';
  ensure(MBID.test(e.releaseId)&&text(e.title)&&typeof e.date==='string'&&(wd?(/^Q[1-9]\d*$/.test(e.wikidataId)&&a.acquisition?.officialReleaseId===e.releaseId&&a.trackSource==='https://www.wikidata.org/wiki/'+e.wikidataId):(!e.provider&&a.trackSource==='https://musicbrainz.org/release/'+e.releaseId)),'Edición inválida: '+a.id);
  if(e.dataset)ensure(!wd&&validDataset(e.dataset),'Procedencia de dump inválida: '+a.id);
  if(wd)ensure(a.tracks.every((t,i)=>t.position===i+1&&t.disc===undefined),'Orden Wikidata inválido: '+a.id);
 }else ensure(legacy.has(a.id),'Lista sin edición verificable: '+a.id);
 const keys=new Set();
 for(const t of a.tracks){
  ensure(positive(t.position)&&text(t.title)&&(t.disc===undefined||positive(t.disc))&&(!a.trackEdition||a.trackEdition.provider==='wikidata'||positive(t.disc)),'Pista incompleta: '+a.id);
  ensure(t.durationMs===undefined||positive(t.durationMs),'Duración inválida: '+a.id);
  ensure(t.number===undefined||text(t.number),'Número inválido: '+a.id);
  ensure(t.artistCredit===undefined||text(t.artistCredit),'Crédito de pista inválido: '+a.id);
  const key=(t.disc??1)+':'+t.position;ensure(!keys.has(key),'Posición repetida: '+a.id);keys.add(key);
 }
}

export function validateCatalog(c,covers){
 ensure(c?.schemaVersion===1&&text(c.date)&&text(c.kind)&&text(c.licenseNote)&&Array.isArray(c.artists)&&Array.isArray(c.albums),'Esquema de catálogo incompatible.');
 const artists=new Set(),albums=new Set();
 for(const a of c.artists){
  ensure(MBID.test(a.id)&&!artists.has(a.id)&&text(a.name)&&text(a.type),'Identidad de artista inválida: '+a.id);artists.add(a.id);
  ensure(['confirmed','ambiguous','unknown'].includes(a.originStatus)&&Array.isArray(a.countries)&&a.countries.every(v=>/^[A-Z]{2}$/.test(v))&&sources(a.originSources)&&https(a.source),'Origen/identidad inválido: '+a.id);
  ensure(a.originStatus!=='confirmed'||(a.countries.length>0&&a.originSources.length>0&&text(a.originEvidence)),'Origen confirmado sin evidencia: '+a.id);
  ensure(a.listenerCount===null||(Number.isInteger(a.listenerCount)&&a.listenerCount>=0&&https(a.popularitySource)),'Métrica sin fuente: '+a.id);
  ensure(a.listenCount===null||(Number.isInteger(a.listenCount)&&a.listenCount>=0),'Reproducciones inválidas: '+a.id);
  ensure(['recognized','little-known','underground','intermediate','unknown'].includes(a.notoriety)&&(a.notoriety==='unknown'||a.listenerCount!==null),'Notoriedad sin métrica: '+a.id);
 }
 for(const a of c.albums){
  ensure(MBID.test(a.id)&&!albums.has(a.id)&&text(a.title)&&text(a.artistCredit),'Grupo de lanzamiento inválido: '+a.id);albums.add(a.id);
  ensure(Array.isArray(a.artistIds)&&a.artistIds.length&&a.artistIds.every(v=>MBID.test(v))&&new Set(a.artistIds).size===a.artistIds.length&&typeof a.creditsComplete==='boolean','Créditos inválidos: '+a.id);
  ensure(!a.creditsComplete||a.artistIds.every(v=>artists.has(v)),'Créditos incompletos: '+a.id);
  ensure(a.year===null||(Number.isInteger(a.year)&&a.year>=1000&&a.year<=2100&&https(a.dateSource)),'Año inválido: '+a.id);
  ensure(strings(a.genres)&&strings(a.languages)&&sources(a.genreEvidence)&&sources(a.languageEvidence)&&sources(a.instrumentalEvidence)&&https(a.source),'Metadatos inválidos: '+a.id);
  ensure((!a.genres.length||a.genreEvidence.length)&&(!a.languages.length||a.languageEvidence.length),'Metadato sin procedencia: '+a.id);
  ensure(['complete','partial','unknown'].includes(a.languageCoverage)&&['confirmed','not-instrumental','mixed','unknown'].includes(a.instrumental),'Estado de idioma/instrumental inválido: '+a.id);
  ensure(a.instrumental!=='confirmed'||(a.instrumentalEvidence.length>0&&!a.languages.length),'Instrumental sin prueba: '+a.id);
  ensure(Array.isArray(a.links)&&a.links.every(l=>text(l.platform)&&text(l.kind)&&https(l.url)),'Enlace inválido: '+a.id);
  if(a.acquisition){
   const e=a.acquisition;
   ensure(e.primaryType==='Album'&&strings(e.secondaryTypes)&&MBID.test(e.officialReleaseId)&&e.officialReleaseSource==='https://musicbrainz.org/release/'+e.officialReleaseId&&text(e.verifiedAt),'Adquisición sin edición oficial: '+a.id);
  }
  validateTrackData(a);
 }
 ensure(covers&&typeof covers==='object'&&!Array.isArray(covers),'Referencias de portada inválidas.');
 for(const [id,url] of Object.entries(covers))ensure(albums.has(id)&&/^https:\/\/coverartarchive\.org\/release\/[0-9a-f-]{36}\/front-250$/.test(url)&&MBID.test(url.split('/')[4]),'Referencia de portada no válida: '+id);
 return c;
}
export function coverage(c){
 const a=new Map(c.artists.map(v=>[v.id,v]));
 const countries=new Set(),valid=c.albums.filter(v=>v.creditsComplete&&v.artistIds.every(id=>a.get(id)?.originStatus==='confirmed'&&a.get(id)?.countries.length));
 for(const v of valid)for(const id of v.artistIds)for(const x of a.get(id).countries)countries.add(x);
 return {artists:c.artists.length,albums:c.albums.length,countries:countries.size,albumCountry:valid.length,tracklists:c.albums.filter(a=>a.tracks.length).length,tracks:c.albums.reduce((n,a)=>n+a.tracks.length,0)};
}

export function initialQueue(c){
 return {schemaVersion:1,provider:{blocked:false,nextEligibleAt:null,reason:null},jobs:Object.fromEntries(c.albums.map(a=>[a.id,{type:'tracklist',entityId:a.id,status:a.tracks.length?'done':'pending',attempts:0,lastAttemptAt:null,nextAttemptAt:null,reason:null}]))};
}
export function validateQueue(queue,c){
 ensure(queue?.schemaVersion===1&&queue.provider&&typeof queue.provider.blocked==='boolean'&&when(queue.provider.nextEligibleAt)&&queue.jobs&&typeof queue.jobs==='object'&&!Array.isArray(queue.jobs),'Cola incompatible.');
 ensure(queue.bulkCursor===undefined||validBulkCursor(queue.bulkCursor),'Cursor de volcado inválido.');
 ensure(queue.artistCursor===undefined||validBulkCursor(queue.artistCursor,ARTIST_DUMP_SOURCE),'Cursor de artistas inválido.');
 ensure(queue.acquisition===undefined||['tracks','expansion'].includes(queue.acquisition.nextLane),'Turno de adquisición inválido.');
 const validOffset=j=>(j.releaseOffset===undefined||(Number.isInteger(j.releaseOffset)&&j.releaseOffset>=0))&&(j.wikidataNext===undefined||when(j.wikidataNext))&&(j.editionHint===undefined||(MBID.test(j.editionHint.releaseId)&&/^Q[1-9]\d*$/.test(j.editionHint.wikidataId)));
 ensure(Object.keys(queue.jobs).length===c.albums.length,'Cola no cubre todos los álbumes.');
 for(const a of c.albums){const j=queue.jobs[a.id];ensure(j?.type==='tracklist'&&j.entityId===a.id&&states.has(j.status)&&Number.isInteger(j.attempts)&&j.attempts>=0&&when(j.lastAttemptAt)&&when(j.nextAttemptAt)&&validOffset(j),'Trabajo inválido: '+a.id);ensure((j.status==='done')===Boolean(a.tracks.length),'Cola y lista incoherentes: '+a.id);}
 if(queue.expansion!==undefined){
  const e=queue.expansion;
  ensure(e?.schemaVersion===1&&e.countries&&e.artists&&e.groups&&e.providers,'Cola de expansión incompatible.');
  for(const p of Object.values(e.providers))ensure(typeof p.blocked==='boolean'&&when(p.nextEligibleAt),'Estado de proveedor inválido.');
  for(const [code,j] of Object.entries(e.countries))ensure(/^[A-Z]{2}$/.test(code)&&Number.isInteger(j.offset)&&j.offset>=0&&when(j.nextAttemptAt),'Cursor de país inválido.');
  for(const [id,j] of Object.entries(e.artists))ensure(MBID.test(id)&&j.id===id&&/^[A-Z]{2}$/.test(j.country)&&['identity','discography','done','review'].includes(j.stage)&&Number.isInteger(j.offset)&&j.offset>=0&&when(j.nextAttemptAt),'Trabajo de artista inválido.');
  for(const [id,j] of Object.entries(e.groups))ensure(MBID.test(id)&&j.id===id&&MBID.test(j.artistId)&&e.artists[j.artistId]&&['pending','done','review'].includes(j.status)&&when(j.nextAttemptAt)&&validOffset(j),'Trabajo de álbum inválido.');
 }
 return queue;
}

// This floor makes the already published snapshot a regression gate. The
// current milestone only adds tracklists; an intentional future metadata
// correction must explicitly migrate the floor, never silently erase it.
export function makeFloor(c,covers,provenance){
 validateCatalog(c,covers);
 return {schemaVersion:1,provenance,coverage:coverage(c),artists:Object.fromEntries(c.artists.map(a=>[a.id,hashObject(a)])),albums:Object.fromEntries(c.albums.map(a=>[a.id,hashObject(albumCore(a))])),tracks:Object.fromEntries(c.albums.filter(a=>a.tracks.length).map(a=>[a.id,hashObject(trackData(a))])),covers:hashObject(covers)};
}
export function assertFloor(c,covers,floor){
 ensure(floor?.schemaVersion===1&&floor.artists&&floor.albums&&floor.tracks&&floor.covers,'Falta la referencia de migración.');
 const artists=new Map(c.artists.map(a=>[a.id,a])),albums=new Map(c.albums.map(a=>[a.id,a]));
 for(const [id,h] of Object.entries(floor.artists))ensure(artists.has(id)&&hashObject(artists.get(id))===h,'Regresión de artista: '+id);
 for(const [id,h] of Object.entries(floor.albums))ensure(albums.has(id)&&hashObject(albumCore(albums.get(id)))===h,'Regresión de álbum/metadatos: '+id);
 for(const [id,h] of Object.entries(floor.tracks))ensure(albums.has(id)&&hashObject(trackData(albums.get(id)))===h,'Regresión de lista publicada: '+id);
 // The v0.6.1 floor hashes the original cover map. Project onto the
 // original album IDs so additions for new albums cannot invalidate it.
 const originalCovers=Object.fromEntries(Object.entries(covers).filter(([id])=>Object.hasOwn(floor.albums,id)));
 ensure(hashObject(originalCovers)===floor.covers,'Regresión de portadas.');
 ensure(coverage(c).tracklists>=floor.coverage.tracklists&&coverage(c).tracks>=floor.coverage.tracks,'Cobertura inferior a la migración.');
}
export function assertNoRegression(old,next){
 assertFloor(next.catalog,next.covers,makeFloor(old.catalog,old.covers,{kind:'previous-snapshot'}));
}

const shardPaths=()=>['artists','albums'].flatMap(kind=>prefixes.map(p=>kind+'/'+p+'.ndjson'));
const ndjson=rows=>rows.map(canonical).join('\n')+(rows.length?'\n':'');
const manifestContent=m=>({schemaVersion:m.schemaVersion,meta:m.meta,artistOrder:m.artistOrder,albumOrder:m.albumOrder,files:Object.fromEntries(Object.entries(m.files).filter(([p])=>p!=='queue.json'))});
export function prepareStore({catalog,covers,queue,provenance}){
 validateCatalog(catalog,covers);validateQueue(queue,catalog);
 const {artists,albums,...meta}=catalog;
 const records={};
 for(const path of shardPaths()){
  const [kind,p]=path.split('/');
  records[path]=ndjson((kind==='artists'?artists:albums).filter(x=>x.id[0]===p[0]).sort((a,b)=>a.id.localeCompare(b.id)));
 }
 records['covers.json']=canonical(covers)+'\n';records['queue.json']=canonical(queue)+'\n';
 const manifest={schemaVersion:1,meta,artistOrder:artists.map(a=>a.id),albumOrder:albums.map(a=>a.id),files:Object.fromEntries(Object.entries(records).map(([p,v])=>[p,{sha256:sha256(v),bytes:Buffer.byteLength(v)}])),coverage:coverage(catalog),provenance};
 manifest.snapshotId=hashObject(manifestContent(manifest));
 return {manifest,records};
}
export async function readStore(root){
 root=resolve(root);
 const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
 ensure(manifest?.schemaVersion===1&&manifest.files&&manifest.provenance,'Manifiesto no compatible.');
 const paths=[...shardPaths(),'covers.json','queue.json'];
 ensure(Object.keys(manifest.files).length===paths.length&&paths.every(k=>Object.hasOwn(manifest.files,k)),'Manifiesto incompleto.');
 ensure(hashObject(manifestContent(manifest))===manifest.snapshotId,'Identidad del snapshot incorrecta.');
 const parsed={};
 for(const path of paths){
  const v=await readFile(join(root,path),'utf8'),meta=manifest.files[path];
  ensure(sha256(v)===meta.sha256&&Buffer.byteLength(v)===meta.bytes,'Hash de archivo incorrecto: '+path);
  parsed[path]=path.endsWith('.ndjson')?v.split('\n').filter(Boolean).map(x=>JSON.parse(x)):JSON.parse(v);
 }
 function ordered(kind,order){
  const rows=paths.filter(p=>p.startsWith(kind+'/')).flatMap(p=>{ensure(parsed[p].every(x=>x.id?.[0]===p.split('/')[1][0]),'Identidad en fragmento incorrecto: '+p);return parsed[p];});
  const byId=new Map(rows.map(x=>[x.id,x]));
  ensure(Array.isArray(order)&&rows.length===byId.size&&order.length===rows.length&&new Set(order).size===rows.length&&order.every(id=>byId.has(id)),'Índice de orden inválido: '+kind);
  return order.map(id=>byId.get(id));
 }
 const catalog=validateCatalog({...manifest.meta,artists:ordered('artists',manifest.artistOrder),albums:ordered('albums',manifest.albumOrder)},parsed['covers.json']);
 ensure(canonical(coverage(catalog))===canonical(manifest.coverage),'Cobertura del manifiesto incorrecta.');
 return {catalog,covers:parsed['covers.json'],queue:validateQueue(parsed['queue.json'],catalog),provenance:manifest.provenance,manifest};
}

// Atomic local checkpoint: verified complete replacement, then rename.
// Git persists the verified result at the end of a bounded job.
export async function writeStore(root,data){
 root=resolve(root);await mkdir(dirname(root),{recursive:true});
 const {manifest,records}=prepareStore(data);
 const staging=await mkdtemp(join(dirname(root),'.catalog-stage-'));
 const backup=staging+'-old';let moved=false,installed=false;
 try{
  for(const [path,value] of Object.entries(records)){await mkdir(dirname(join(staging,path)),{recursive:true});await writeFile(join(staging,path),value);}
  await writeFile(join(staging,'manifest.json'),json(manifest));await readStore(staging);
  try{await rename(root,backup);moved=true;}catch(e){if(e.code!=='ENOENT')throw e;}
  await rename(staging,root);installed=true;
  if(moved)await rm(backup,{recursive:true,force:true});
  return manifest;
 }catch(e){if(moved&&!installed)await rename(backup,root);throw e;}finally{await rm(staging,{recursive:true,force:true});}
}
export async function readJson(path){return JSON.parse(await readFile(path,'utf8'));}
export async function writeJson(path,value){await mkdir(dirname(resolve(path)),{recursive:true});await writeFile(path,json(value));}
