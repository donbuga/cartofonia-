import {readStore,writeStore,assertFloor,assertNoRegression,coverage,readJson} from './catalog-store.mjs';
import {normalizeRelease,bestRelease,coverRelease} from './import-tracklists.mjs';
import {appendFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const HOUR=3600000,DAY=24*HOUR;
const iso=ms=>new Date(ms).toISOString();
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const due=(date,now)=>!date||Date.parse(date)<=now;
export class HttpError extends Error{
 constructor(status,message,retryAt=null){super(message);this.status=status;this.retryAt=retryAt;}
}
export class StopError extends Error{}
export function retryAfter(value,now){
 if(!value)return null;
 const ms=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value);
 return Number.isFinite(ms)?Math.max(now,ms):null;
}
export class MusicBrainzClient{
 constructor({fetcher=fetch,now=Date.now,sleep=delay,random=Math.random,budgetMs=12*60*1000,maxRequests=250,intervalMs=2000,baseUrl='https://musicbrainz.org/ws/2/',providerName='MusicBrainz'}={}){
  Object.assign(this,{fetcher,now,sleep,random,baseUrl,providerName,deadline:now()+budgetMs,maxRequests,intervalMs:Math.max(1000,intervalMs),requests:0,errors:0,consecutive:0,recent:[],nextAllowed:0,stopReason:null,blocked:false,retryAt:null});
 }
 record(success,err=null){
  this.recent.push(success);if(this.recent.length>20)this.recent.shift();
  if(success){this.consecutive=0;return;}
  this.errors++;this.consecutive++;
  const now=this.now(),pause=Math.min(120000,4000*2**Math.min(this.consecutive-1,5))+Math.floor(this.random()*1000);
  this.nextAllowed=Math.max(this.nextAllowed,now+pause,err?.retryAt??0);
  if(err?.status===403){this.blocked=true;this.stopReason=this.providerName+' denegó el acceso (403). Se requiere revisión antes de reanudar.';return;}
  if(this.consecutive>=4||(this.recent.length>=20&&this.recent.filter(x=>!x).length/this.recent.length>=0.2)){this.stopReason='Circuito abierto: exceso de errores de '+this.providerName+'.';this.retryAt=Math.max(now+6*HOUR,err?.retryAt??0);}
  else if(err?.retryAt&&err.retryAt>=this.deadline){this.stopReason=this.providerName+' solicitó una espera mayor al presupuesto.';this.retryAt=err.retryAt;}
 }
 async request(path,valid=()=>true,options={}){
  if(this.stopReason)throw new StopError(this.stopReason);
  if(this.requests>=this.maxRequests||this.now()>=this.deadline||this.nextAllowed>=this.deadline)throw new StopError('Presupuesto del lote agotado.');
  await this.sleep(Math.max(0,this.nextAllowed-this.now()));
  const remaining=this.deadline-this.now();if(remaining<=0)throw new StopError('Presupuesto del lote agotado.');
  this.nextAllowed=this.now()+this.intervalMs;this.requests++;
  try{
   const response=await this.fetcher(this.baseUrl+path,{...options,headers:{'User-Agent':'Cartofonia/0.6.2 (https://github.com/donbuga/cartofonia-/issues)','Accept':'application/json',...options.headers},signal:AbortSignal.timeout(Math.max(1,Math.min(18000,remaining)))});
   if(response.status===404){this.record(true);throw new HttpError(404,'Edición no localizada.');}
   if(!response.ok)throw new HttpError(response.status,'HTTP '+response.status,retryAfter(response.headers?.get('retry-after'),this.now()));
   const value=await response.json();if(!valid(value))throw new HttpError(0,'Respuesta de '+this.providerName+' incompleta.');this.record(true);return value;
  }catch(error){
   if(error?.status===404)throw error;
   const err=error instanceof HttpError?error:new HttpError(0,'Error de conexión o respuesta inválida.');
   this.record(false,err);throw err;
  }
 }
}
export async function getTracklist(album,covers,client){
 const cover=coverRelease(covers[album.id]);
 if(cover){
  try{
   const r=await client.request('release/'+cover+'?inc=recordings+release-groups+artist-credits&fmt=json',v=>v&&typeof v.id==='string');
   const t=normalizeRelease(r,album.id,album.artistCredit);if(t)return t;
  }catch(e){if(e.status!==404)throw e;}
 }
 try{
  const r=await client.request('release?release-group='+album.id+'&limit=15&status=official&inc=recordings+release-groups+artist-credits&fmt=json',v=>Array.isArray(v?.releases));
  if(!Array.isArray(r?.releases))throw new HttpError(0,'Respuesta de ediciones incompleta.');
  return bestRelease(r.releases,album.id,album.artistCredit);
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
 const jobs=Object.values(queue.jobs).filter(j=>['pending','retry','not-found'].includes(j.status)&&due(j.nextAttemptAt,now())).sort((a,b)=>(Date.parse(a.nextAttemptAt??'1970-01-01')-Date.parse(b.nextAttemptAt??'1970-01-01'))||(a.attempts-b.attempts)||a.entityId.localeCompare(b.entityId));
 for(const j of jobs){
  if(attempted>=maxJobs||client.stopReason){reason=client.stopReason??'Presupuesto de trabajos agotado.';break;}
  const a=map.get(j.entityId);if(a.tracks.length)throw Error('Trabajo pendiente de una lista verificada.');
  let entry,err;
  try{entry=await getTracklist(a,covers,client);}catch(e){if(e instanceof StopError){reason=e.message;break;}if(!(e instanceof HttpError))throw e;err=e;}
  attempted++;j.attempts++;j.lastAttemptAt=iso(now());
  if(entry){Object.assign(a,entry);j.status='done';j.nextAttemptAt=null;j.reason=null;added++;}
  else if(err){
   j.status=err.status===403?'blocked':'retry';j.reason=err.message;
   j.nextAttemptAt=iso(Math.max(now()+Math.min(14*DAY,18*HOUR*2**Math.min(j.attempts-1,5)),err.retryAt??0));
  }else{j.status='not-found';j.reason='No se encontró una edición oficial con lista completa en las candidatas consultadas.';j.nextAttemptAt=iso(now()+30*DAY);}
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

export async function main(){
 const [root='.catalog-data/catalog-store',floorPath='data/migration-floor.json']=process.argv.slice(2);
 const resume=process.env.RESUME_PROVIDER==='true';
 const data=await readStore(root),floor=await readJson(floorPath);
 assertFloor(data.catalog,data.covers,floor);
 const before=data.manifest.snapshotId;
 const maxJobs=process.env.CATALOG_MAX_JOBS?Number(process.env.CATALOG_MAX_JOBS):100;
 if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>100)throw Error('CATALOG_MAX_JOBS inválido.');
 const checkpoint=async next=>{assertFloor(next.catalog,next.covers,floor);await writeStore(root,next);};
 const {expandCatalog}=await import('./expand-catalog.mjs');
 const client=new MusicBrainzClient();
 const expansion=await expandCatalog(data,{client,resume,maxJobs,checkpoint});
 // All MusicBrainz calls use the same client, rate limit, circuit and budget.
 const result=await refresh(data,{client,resume:false,maxJobs:Math.max(1,Math.floor(maxJobs/3)),checkpoint});
 assertFloor(data.catalog,data.covers,floor);
 if(expansion.editorialAdded||expansion.albumsAdded||result.added)data.catalog.date=new Date().toISOString().slice(0,10);
 const manifest=await writeStore(root,data);
 const report={...result,expansion,snapshotId:manifest.snapshotId,coverage:coverage(data.catalog),pending:Object.values(data.queue.jobs).filter(j=>j.status!=='done').length,publicationChanged:before!==manifest.snapshotId};
 console.log(JSON.stringify(report,null,2));
 if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'snapshot_id='+manifest.snapshotId+'\n'+'data_changed='+report.publicationChanged+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,'### Adquisición de catálogo\n\n'+JSON.stringify(report,null,2).split('\n').map(l=>'    '+l).join('\n')+'\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
