import {createReadStream} from 'node:fs';
import {appendFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {MBID,DUMP_SOURCE,canonical,validBulkCursor,assertFloor,assertNoRegression,coverage,initialQueue,readJson,readStore,validateCatalog,validateQueue,writeJson,writeStore,prepareStore} from './catalog-store.mjs';
import {normalizeRelease} from './import-tracklists.mjs';
import {normalizeGroup} from './expand-catalog.mjs';

const str=v=>typeof v==='string'?v.trim():'';
const confirmed=a=>MBID.test(a?.id)&&a.originStatus==='confirmed'&&a.countries?.length===1&&/^[A-Z]{2}$/.test(a.countries[0])&&str(a.name)&&a.originSources?.length;
const artistCredit=r=>Array.isArray(r?.['artist-credit'])&&r['artist-credit'].length===1&&MBID.test(r['artist-credit'][0]?.artist?.id)?r['artist-credit'][0]:null;
function eligibleArtists(data){
 const known=new Map(data.catalog.artists.filter(confirmed).map(a=>[a.id,a]));
 for(const j of Object.values(data.queue.expansion?.artists??{})){
  if(!data.catalog.artists.some(a=>a.id===j.id)&&j.stage==='discography'&&confirmed(j.artist)&&j.artist.id===j.id&&j.artist.countries[0]===j.country)known.set(j.id,j.artist);
 }
 return known;
}
export function dumpTargets(data){
 const artistIds=[...eligibleArtists(data).keys()].sort();
 const set=new Set(artistIds);
 const bootstrapPrefixBytes=!data.queue.bulkCursor&&data.catalog.albums.some(a=>a.trackEdition?.dataset?.source==='https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261222-001001/release.tar.xz'&&a.trackEdition.dataset.mode==='prefix'&&a.trackEdition.dataset.sha256==='3bd01cd503788f46d4778d6d4d33944ab7ff0547cb7b6f7ec6d646c35b76a5dc')?134217728:0;
 return {artistIds,bulkCursor:data.queue.bulkCursor??null,bootstrapPrefixBytes,pendingAlbums:data.catalog.albums.filter(a=>!a.tracks.length&&a.creditsComplete&&a.artistIds.length===1&&set.has(a.artistIds[0])).map(a=>a.id),existingAlbums:data.catalog.albums.map(a=>a.id)};
}
function metadata(report){
 if(!DUMP_SOURCE.test(report?.source)||!['prefix','full','blocks'].includes(report.mode)||!(/^[0-9a-f]{64}$/).test(report.sha256))throw Error('Procedencia de dump inválida');
 const d={source:report.source,mode:report.mode,sha256:report.sha256};
 if(report.mode==='blocks'){
  const c=report.cursor;
  if(!validBulkCursor(c)||c.source!==report.source||!Number.isSafeInteger(report.startBlock)||report.startBlock<0||!Number.isSafeInteger(report.firstBlock)||report.firstBlock<0||report.firstBlock>report.startBlock||!Number.isSafeInteger(report.endBlock)||report.endBlock<report.startBlock||report.endBlock!==c.nextBlock||(!c.complete&&report.startBlock===report.endBlock)||!Number.isSafeInteger(report.bytesReceived)||report.bytesReceived<24||report.bytesReceived>256*1024*1024)throw Error('Rango/cursor de dump inválido');
  Object.assign(d,{indexSha256:c.indexSha256,firstBlock:report.startBlock,endBlock:report.endBlock});
 }
 return d;
}
function validateAdvance(data,report){
 if(report.mode!=='blocks')return;
 const old=data.queue.bulkCursor??null,c=report.cursor;
 if(canonical(report.previousCursor)!==canonical(old))throw Error('Cursor de partida obsoleto');
 if(old?.source===c.source){
  if(['indexSha256','fileSize','totalBlocks','memberStart','memberEnd'].some(k=>old[k]!==c[k])||report.startBlock!==old.nextBlock||(old.complete&&!c.complete))throw Error('Avance del cursor incoherente');
 }else if(old&&c.source<old.source)throw Error('No se retrocede a un volcado anterior');
}
function validatedGroup(g,artistId,queue){
 if(g?.['primary-type']!=='Album'||!MBID.test(g.id)||!str(g.title))return null;
 const result=normalizeGroup(g,artistId);
 if(result?.artistCredit)return {...result,genres:[]}; // CC0 core only.
 // Some releases omit the nested group credit. Only reuse independently
 // verified discography evidence, not an inference from a release title.
 const prior=queue.expansion?.groups?.[g.id];
 if(g['artist-credit']==null&&prior?.status==='pending'&&prior.artistId===artistId&&prior.title===str(g.title)&&str(prior.artistCredit)&&Array.isArray(prior.secondaryTypes)&&prior.secondaryTypes.every(str))return {...prior,genres:[]};
 return null;
}
function candidate(data,artists,albums,r,dataset){
 if(!MBID.test(r?.id)||r.status!=='Official'||!MBID.test(r['release-group']?.id))return null;
 const group=r['release-group'],credit=artistCredit(r),artist=artists.get(credit?.artist?.id);
 if(!artist)return null;
 const existing=albums.get(group.id);
 if(existing&&(existing.tracks.length||!existing.creditsComplete||existing.artistIds.length!==1||existing.artistIds[0]!==artist.id))return null;
 const normalized=existing?null:validatedGroup(group,artist.id,data.queue);
 if(!existing&&!normalized)return null;
 const albumArtist=existing?.artistCredit??normalized.artistCredit;
 const t=normalizeRelease(r,group.id,albumArtist);
 if(!t||t.tracks.length>1000)return null;
 // Refuse holes or duplicated media/positions, even if counts happen to agree.
 const discs=[...new Set(t.tracks.map(v=>v.disc))].sort((a,b)=>a-b);
 if(discs.length!==r.media.length||discs.some((v,i)=>v!==i+1)||discs.some(d=>t.tracks.filter(v=>v.disc===d).some((v,i)=>v.position!==i+1)))return null;
 t.trackEdition.dataset=dataset;
 return {groupId:group.id,artist,existing,normalized,tracks:t,release:r.id,front:r['cover-art-archive']?.front===true,
  rank:[existing?.acquisition?.officialReleaseId===r.id?'0':'1',str(r.date)||'9999',r.id].join(':')};
}
function albumFrom(c,date){
 const g=c.normalized,source='https://musicbrainz.org/release-group/'+g.id;
 return {id:g.id,title:g.title,year:g.year,artistIds:[c.artist.id],artistCredit:g.artistCredit,creditsComplete:true,
  genres:[],genreEvidence:[],languages:[],languageCoverage:'unknown',instrumental:'unknown',languageEvidence:[],instrumentalEvidence:[],
  source,dateSource:source,links:[],cover:null,enrichment:{albumTypeStatus:'confirmed',languageCandidates:[],noLyricsCandidates:[],trackReferences:[],notes:g.secondaryTypes.length?['Tipos secundarios: '+g.secondaryTypes.join(', ')]:[]},
  acquisition:{primaryType:'Album',secondaryTypes:g.secondaryTypes,officialReleaseId:c.release,officialReleaseSource:'https://musicbrainz.org/release/'+c.release,verifiedAt:date},...c.tracks};
}
const groupFor=(data,c)=>data.queue.expansion?.groups?.[c.groupId];
function markGroup(data,c){const job=groupFor(data,c);if(job&&job.artistId===c.artist.id){job.status='done';job.reason=null;job.nextAttemptAt=null;delete job.releaseOffset;delete job.editionHint;}}
export async function applyDump(data,rows,report,{maxNew=80,maxTracklists=250,date=new Date().toISOString()}={}){
 if(!Number.isInteger(maxNew)||maxNew<0||maxNew>500||!Number.isInteger(maxTracklists)||maxTracklists<0||maxTracklists>1000)throw Error('Presupuesto de importación inválido');
 const dataset=metadata(report),prior=structuredClone(data),artists=eligibleArtists(data),albums=new Map(data.catalog.albums.map(a=>[a.id,a]));
 validateAdvance(data,report);
 const best=new Map(),conflicts=new Set(),stats={scanned:0,rejected:0,eligible:0,albumsAdded:0,artistsAdded:0,tracklistsAdded:0,tracksAdded:0};
 for await(const row of rows){
  stats.scanned++;
  if(stats.scanned>20000)throw Error('Lote demasiado grande; dividir selección');
  const c=candidate(data,artists,albums,row,dataset);
  if(!c){stats.rejected++;continue;}
  stats.eligible++;
  const other=best.get(c.groupId);
  if(other&&(!c.existing&&(other.artist.id!==c.artist.id||other.normalized.title!==c.normalized.title||other.normalized.year!==c.normalized.year||JSON.stringify(other.normalized.secondaryTypes)!==JSON.stringify(c.normalized.secondaryTypes))))conflicts.add(c.groupId);
  if(!other||c.rank<other.rank)best.set(c.groupId,c);
 }
 for(const id of conflicts)best.delete(id);
 stats.conflicts=conflicts.size;
 // Do not overwrite existing verified tracklists or core metadata.
 for(const c of [...best.values()].filter(c=>c.existing).sort((a,b)=>a.groupId.localeCompare(b.groupId)).slice(0,maxTracklists)){
  Object.assign(c.existing,c.tracks);
  const job=data.queue.jobs[c.groupId];job.status='done';job.nextAttemptAt=null;job.reason=null;delete job.releaseOffset;delete job.editionHint;
  markGroup(data,c);stats.tracklistsAdded++;stats.tracksAdded+=c.tracks.tracks.length;
 }
 // Balance artists/countries rather than importing the largest discography first.
 const known=new Set(data.catalog.artists.map(a=>a.id)),counts=new Map(),countryCounts=new Map();
 for(const a of data.catalog.albums)if(a.creditsComplete&&a.artistIds.length===1)counts.set(a.artistIds[0],(counts.get(a.artistIds[0])??0)+1);
 for(const a of artists.values())if(known.has(a.id)&&(counts.get(a.id)??0)>0)countryCounts.set(a.countries[0],(countryCounts.get(a.countries[0])??0)+1);
 const pending=[...best.values()].filter(c=>!c.existing);
 while(pending.length&&stats.albumsAdded<maxNew){
  pending.sort((a,b)=>Number(known.has(a.artist.id))-Number(known.has(b.artist.id))||
   (countryCounts.get(a.artist.countries[0])??0)-(countryCounts.get(b.artist.countries[0])??0)||
   (counts.get(a.artist.id)??0)-(counts.get(b.artist.id)??0)||
   Number(a.normalized.secondaryTypes.length>0)-Number(b.normalized.secondaryTypes.length>0)||a.groupId.localeCompare(b.groupId));
  const c=pending.shift(),id=c.artist.id,isKnown=known.has(id),count=counts.get(id)??0,country=c.artist.countries[0];
  if(count>=(isKnown&&prior.catalog.artists.some(a=>a.id===id)?10:5)||(!isKnown&&(countryCounts.get(country)??0)>=10))continue;
  const album=albumFrom(c,date);
  if(!isKnown){data.catalog.artists.push(c.artist);known.add(id);stats.artistsAdded++;countryCounts.set(country,(countryCounts.get(country)??0)+1);}
  data.catalog.albums.push(album);data.queue.jobs[album.id]=initialQueue({albums:[album]}).jobs[album.id];
  if(c.front)data.covers[album.id]='https://coverartarchive.org/release/'+c.release+'/front-250';
  markGroup(data,c);counts.set(id,count+1);stats.albumsAdded++;stats.tracklistsAdded++;stats.tracksAdded+=album.tracks.length;
 }
 if(report.mode==='blocks'){
  if([...best.values()].filter(c=>c.existing).length>maxTracklists||pending.length)throw Error('Lote excede presupuesto de importación; reducir el rango antes de avanzar');
  if(report.startBlock===report.endBlock&&stats.scanned)throw Error('Rango vacío con registros');
  data.queue.bulkCursor=structuredClone(report.cursor);
 }
 if(stats.tracklistsAdded)data.catalog.date=date.slice(0,10);
 validateCatalog(data.catalog,data.covers);validateQueue(data.queue,data.catalog);assertNoRegression(prior,data);
 return {...stats,distinctEligible:best.size,coverage:coverage(data.catalog)};
}
async function hashFile(path){const hash=createHash('sha256');for await(const chunk of createReadStream(path))hash.update(chunk);return hash.digest('hex');}
async function* readRows(path){for await(const line of createInterface({input:createReadStream(path),crlfDelay:Infinity}))if(line.trim())yield JSON.parse(line);}
async function main(){
 const [command,root,arg,reportPath,floorPath='data/migration-floor.json']=process.argv.slice(2);
 const data=await readStore(root);
 if(command==='targets'){await writeJson(arg,dumpTargets(data));return;}
 if(!['preview','apply'].includes(command))throw Error('Uso: targets STORE TARGETS | preview/apply STORE SELECTION REPORT [FLOOR]');
 const report=await readJson(reportPath),floor=await readJson(floorPath);
 assertFloor(data.catalog,data.covers,floor);
 if(report.selectedSha256!==await hashFile(arg))throw Error('Hash de selección inválido');
 const before=coverage(data.catalog),snapshot=data.manifest.snapshotId;
 const result=await applyDump(data,readRows(arg),report);
 if(result.scanned!==report.selected)throw Error('Cantidad de registros no coincide con el informe de extracción');
 assertFloor(data.catalog,data.covers,floor);
 const manifest=command==='apply'?await writeStore(root,data):prepareStore(data).manifest;
 const summary={...result,mode:command,dataset:metadata(report),...(report.mode==='blocks'?{cursor:report.cursor,bytesReceived:report.bytesReceived}:{}),snapshotId:manifest.snapshotId,publicationChanged:snapshot!==manifest.snapshotId,
  delta:Object.fromEntries(Object.entries(result.coverage).map(([k,v])=>[k,v-before[k]]))};
 console.log(JSON.stringify(summary,null,2));
 if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'snapshot_id='+manifest.snapshotId+'\ndata_changed='+summary.publicationChanged+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,'### Importación en lote\n\n'+JSON.stringify(summary,null,2).split('\n').map(l=>'    '+l).join('\n')+'\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
