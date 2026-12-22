import {readStore,writeStore,assertFloor,assertNoRegression,coverage,readJson} from './catalog-store.mjs';
import {normalizeRelease,bestRelease,coverRelease} from './import-tracklists.mjs';
import {appendFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

import {MusicBrainzClient,HttpError,StopError} from './provider-client.mjs';
export {MusicBrainzClient,HttpError,StopError,retryAfter} from './provider-client.mjs';
import {expandCatalog,ensureExpansion} from './expand-catalog.mjs';
import {discoverEditions} from './wikidata-editions.mjs';
const HOUR=3600000,DAY=24*HOUR;
const iso=ms=>new Date(ms).toISOString();
const due=(date,now)=>!date||Date.parse(date)<=now;

const RELEASE_PAGE=5;
export async function getTracklist(album,covers,client,job={}) {
 const offset=job.releaseOffset??0;
 // Prefer the already verified edition, even when it has no cover.
 if(offset===0||job.editionHint)for(const id of new Set([...(offset===0?[album.acquisition?.officialReleaseId]:[]),job.editionHint?.releaseId,...(offset===0?[coverRelease(covers[album.id])]:[])].filter(Boolean))){
  try{
   const r=await client.request('release/'+id+'?inc=recordings+release-groups+artist-credits&fmt=json',v=>v&&v.id===id);
   const t=normalizeRelease(r,album.id,album.artistCredit);if(job.editionHint?.releaseId===id)delete job.editionHint;if(t)return t;
  }catch(e){if(e.status!==404)throw e;if(job.editionHint?.releaseId===id)delete job.editionHint;}
 }
 try{
  const r=await client.request('release?release-group='+album.id+'&limit='+RELEASE_PAGE+'&offset='+offset+'&status=official&inc=recordings+release-groups+artist-credits&fmt=json',v=>Array.isArray(v?.releases));
  const found=bestRelease(r.releases,album.id,album.artistCredit);
  if(found)return found;
  // MusicBrainz can return fewer rows than requested; advance by actual rows.
  if(r.releases.length&&Number.isInteger(r['release-count'])&&offset+r.releases.length<r['release-count'])return {nextReleaseOffset:offset+r.releases.length};
  return null;
 }catch(e){if(e.status===404)return null;throw e;}
}

// Bounded queue; never modify an existing verified tracklist.
export async function refresh(data,{client=new MusicBrainzClient(),now=Date.now,checkpoint=async()=>{},resume=false,maxJobs=100}={}){
 const prior=structuredClone(data);
 const {catalog,covers,queue}=data;
 if(resume){queue.provider={blocked:false,nextEligibleAt:null,reason:null};for(const j of Object.values(queue.jobs))if(j.status==='blocked'){j.status='retry';j.nextAttemptAt=null;j.reason='Reanudación explícita.';}}
 let added=0,attempted=0,processed=0,reason=null;
 if(queue.provider.blocked)reason='Proveedor bloqueado. Revisión manual requerida.';
 else if(!due(queue.provider.nextEligibleAt,now()))reason='Proveedor en pausa hasta '+queue.provider.nextEligibleAt;
 if(reason)return {added,attempted,requests:client.requests,errors:client.errors,reason};
 const map=new Map(catalog.albums.map(a=>[a.id,a]));
 const jobs=Object.values(queue.jobs).filter(j=>['pending','retry','not-found'].includes(j.status)&&due(j.nextAttemptAt,now())).sort((a,b)=>(Date.parse(a.nextAttemptAt??'1970-01-01')-Date.parse(b.nextAttemptAt??'1970-01-01'))||(a.attempts-b.attempts)||Number(!map.get(a.entityId).acquisition)-Number(!map.get(b.entityId).acquisition)||Number(!covers[a.entityId])-Number(!covers[b.entityId])||a.entityId.localeCompare(b.entityId));
 for(const j of jobs){
  if(attempted>=maxJobs||client.stopReason){reason=client.stopReason??'Presupuesto de trabajos agotado.';break;}
  const a=map.get(j.entityId);if(a.tracks.length)throw Error('Trabajo pendiente de una lista verificada.');
  let entry,err;
  try{entry=await getTracklist(a,covers,client,j);}catch(e){if(e instanceof StopError){reason=e.message;break;}if(!(e instanceof HttpError))throw e;err=e;}
  attempted++;j.attempts++;j.lastAttemptAt=iso(now());
  if(entry?.nextReleaseOffset){j.releaseOffset=entry.nextReleaseOffset;j.status='pending';j.nextAttemptAt=null;j.reason='Continuar búsqueda de ediciones oficiales.';}
  else if(entry){Object.assign(a,entry);j.status='done';j.nextAttemptAt=null;j.reason=null;delete j.releaseOffset;delete j.editionHint;added++;}
  else if(err){
   j.status=err.status===403?'blocked':'retry';j.reason=err.message;
   j.nextAttemptAt=iso(Math.max(now()+Math.min(14*DAY,18*HOUR*2**Math.min(j.attempts-1,5)),err.retryAt??0));
  }else{delete j.releaseOffset;j.status='not-found';j.reason='No se encontró una edición oficial con lista completa en las candidatas consultadas.';j.nextAttemptAt=iso(now()+30*DAY);}
  if(client.stopReason){
   queue.provider={blocked:client.blocked,nextEligibleAt:client.blocked?null:iso(client.retryAt??(now()+6*HOUR)),reason:client.stopReason};
   reason=client.stopReason;
  }
  if(++processed%10===0){assertNoRegression(prior,data);await checkpoint(data);}
  if(client.stopReason)break;
 }
 if(!reason&&!jobs.length)reason='No hay trabajos elegibles en esta ejecución.';
 assertNoRegression(prior,data);
 return {added,attempted,requests:client.requests,errors:client.errors,reason};
}

// Alternate short bounded slices with one shared MusicBrainz client. Persist
// which lane gets first opportunity next time, even if a provider fails.
export async function acquire(data,{client=new MusicBrainzClient(),now=Date.now,maxJobs=100,checkpoint=async()=>{},resume=false,...options}={}){
 // Expired cooldowns may be cleared; an explicit access denial never is.
 if(!data.queue.provider.blocked&&data.queue.provider.nextEligibleAt&&due(data.queue.provider.nextEligibleAt,now()))data.queue.provider={blocked:false,nextEligibleAt:null,reason:null};
 const countries=options.countries??await readJson(new URL('../data/expansion-countries.json',import.meta.url));
 ensureExpansion(data,countries);
 const wd=options.wd??new MusicBrainzClient({baseUrl:'https://query.wikidata.org/sparql',providerName:'Wikidata',intervalMs:2000,maxRequests:4,budgetMs:90000});
 const alternate=await discoverEditions(data,{wd,now,maxJobs});
 const discovered=await expandCatalog(data,{client,now,maxJobs,maxSteps:0,checkpoint,resume,...options,countries,wd});
 const totals={added:0,attempted:0,reason:null};
 const expansion={...discovered};
 const counters=['editorialAdded','candidatesAdded','artistsAdded','albumsAdded','review','steps'];
 const trackBudget=Math.max(1,Math.floor(maxJobs/3)),expBudget=Math.max(0,maxJobs-trackBudget);
 let trackLeft=trackBudget,expLeft=expBudget;
 let lane=data.queue.acquisition?.nextLane??'tracks';
 let idle=0;
 while((trackLeft>0||expLeft>0)&&idle<2&&!client.stopReason&&client.requests<client.maxRequests&&now()<client.deadline){
  if(data.queue.provider.blocked||!due(data.queue.provider.nextEligibleAt,now()))break;
  const current=lane;lane=lane==='tracks'?'expansion':'tracks';
  data.queue.acquisition={nextLane:lane};
  let progressed=0;
  if(current==='tracks'&&trackLeft>0){
   const r=await refresh(data,{client,now,checkpoint,maxJobs:Math.min(2,trackLeft)});
   progressed=r.attempted;totals.added+=r.added;totals.attempted+=r.attempted;totals.reason=r.reason;trackLeft-=progressed;
   if(!progressed)trackLeft=0;
  }else if(current==='expansion'&&expLeft>0){
   const r=await expandCatalog(data,{client,now,maxJobs,maxSteps:Math.min(4,expLeft),checkpoint,discoverCandidates:false,...options});
   progressed=r.steps;expLeft-=progressed;
   for(const key of counters)expansion[key]+=r[key];
   for(const key of ['pendingCandidates','pendingGroups','reviewArtists','reviewGroups','countryCoverage','musicbrainzPause'])expansion[key]=r[key];
   if(!progressed)expLeft=0;
  }
  idle=progressed?0:idle+1;
  // Each slice is a verified local checkpoint; Git writes once at end.
  if(progressed)await checkpoint(data);
 }
 if(client.stopReason)totals.reason=client.stopReason;
 if(trackLeft===trackBudget&&expLeft===expBudget&&data.queue.provider.reason)totals.reason=data.queue.provider.reason;
 expansion.requests.musicbrainz=client.requests;expansion.providerErrors.musicbrainz=client.errors;
 return {...totals,added:totals.added+alternate.tracklists,alternative:alternate,requests:client.requests,errors:client.errors,expansion,diagnostics:client.diagnostics,nextLane:data.queue.acquisition?.nextLane??lane};
}

export async function main(){
 const [root='.catalog-data/catalog-store',floorPath='data/migration-floor.json']=process.argv.slice(2);
 const resume=process.env.RESUME_PROVIDER==='true';
 const data=await readStore(root),floor=await readJson(floorPath);
 assertFloor(data.catalog,data.covers,floor);
 const before=data.manifest.snapshotId,baseline=coverage(data.catalog);
 const maxJobs=process.env.CATALOG_MAX_JOBS?Number(process.env.CATALOG_MAX_JOBS):100;
 if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>100)throw Error('CATALOG_MAX_JOBS inválido.');
 const checkpoint=async next=>{assertFloor(next.catalog,next.covers,floor);await writeStore(root,next);};
 const client=new MusicBrainzClient();
 const result=await acquire(data,{client,resume,maxJobs,checkpoint});
 const {expansion}=result;
 assertFloor(data.catalog,data.covers,floor);
 if(expansion.editorialAdded||expansion.albumsAdded||result.added)data.catalog.date=new Date().toISOString().slice(0,10);
 const manifest=await writeStore(root,data);
 const finalCoverage=coverage(data.catalog);
 const coverageDelta=Object.fromEntries(Object.entries(finalCoverage).map(([k,v])=>[k,v-baseline[k]]));
 const report={...result,snapshotId:manifest.snapshotId,coverage:finalCoverage,coverageDelta,pending:Object.values(data.queue.jobs).filter(j=>j.status!=='done').length,publicationChanged:before!==manifest.snapshotId};
 console.log(JSON.stringify(report,null,2));
 if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'snapshot_id='+manifest.snapshotId+'\n'+'data_changed='+report.publicationChanged+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,'### Adquisición de catálogo\n\n'+JSON.stringify(report,null,2).split('\n').map(l=>'    '+l).join('\n')+'\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
