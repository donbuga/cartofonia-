const HOUR=3600000;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export class HttpError extends Error{
 constructor(status,message,retryAt=null,kind=status?'http-'+status:'invalid-shape'){super(message);this.status=status;this.retryAt=retryAt;this.kind=kind;}
}
export class StopError extends Error{}
export function retryAfter(value,now){
 if(!value)return null;
 const ms=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value);
 return Number.isFinite(ms)?Math.max(now,ms):null;
}
export class MusicBrainzClient{
 constructor({fetcher=fetch,now=Date.now,sleep=delay,random=Math.random,budgetMs=12*60*1000,maxRequests=250,intervalMs=3000,baseUrl='https://musicbrainz.org/ws/2/',providerName='MusicBrainz'}={}){
  Object.assign(this,{fetcher,now,sleep,random,baseUrl,providerName,deadline:now()+budgetMs,maxRequests,intervalMs:Math.max(1000,intervalMs),requests:0,errors:0,consecutive:0,recent:[],diagnostics:{},nextAllowed:0,stopReason:null,blocked:false,retryAt:null});
 }
 record(success,err=null,endpoint='other'){
  const d=this.diagnostics[endpoint]??={success:0,errors:{}};if(success)d.success++;else d.errors[err.kind]=(d.errors[err.kind]??0)+1;
  this.recent.push(success);if(this.recent.length>20)this.recent.shift();
  if(success){this.consecutive=0;return;}
  this.errors++;this.consecutive++;
  const now=this.now(),pause=Math.min(120000,4000*2**Math.min(this.consecutive-1,5))+Math.floor(this.random()*1000);
  this.nextAllowed=Math.max(this.nextAllowed,now+pause,err?.retryAt??0);
  if(err?.status===403){this.blocked=true;this.stopReason=this.providerName+' denegó el acceso (403). Se requiere revisión antes de reanudar.';return;}
  if(err?.status===429){this.stopReason=this.providerName+' solicitó reducir las peticiones (429).';this.retryAt=Math.max(now+6*HOUR,err.retryAt??0);return;}
  if(this.consecutive>=4||(this.recent.length>=6&&this.recent.filter(x=>!x).length/this.recent.length>=0.5)||(this.recent.length>=20&&this.recent.filter(x=>!x).length/this.recent.length>=0.2)){this.stopReason='Circuito abierto: exceso de errores de '+this.providerName+'.';this.retryAt=Math.max(now+6*HOUR,err?.retryAt??0);}
  else if(err?.retryAt&&err.retryAt>=this.deadline){this.stopReason=this.providerName+' solicitó una espera mayor al presupuesto.';this.retryAt=err.retryAt;}
 }
 async request(path,valid=()=>true,options={}){
  if(this.stopReason)throw new StopError(this.stopReason);
  if(this.requests>=this.maxRequests||this.now()>=this.deadline||this.nextAllowed>=this.deadline)throw new StopError('Presupuesto del lote agotado.');
  await this.sleep(Math.max(0,this.nextAllowed-this.now()));
  const remaining=this.deadline-this.now();if(remaining<=0)throw new StopError('Presupuesto del lote agotado.');
  this.nextAllowed=this.now()+this.intervalMs;this.requests++;
  const endpoint=path.startsWith('artist/')?'artist-lookup':path.startsWith('release-group?')?'discography':path.startsWith('release/')?'release-lookup':path.startsWith('release?')?'release-browse':this.providerName==='Wikidata'?(path.includes('P5813')?'edition-query':'country-query'):this.providerName==='ListenBrainz'?'popularity':'other';
  let phase='connection';
  try{
   const response=await this.fetcher(this.baseUrl+path,{...options,headers:{'User-Agent':'Cartofonia/0.6.7 (https://github.com/donbuga/cartofonia-/issues)','Accept':'application/json',...options.headers},signal:AbortSignal.timeout(Math.max(1,Math.min(25000,remaining)))});
   if(response.status===404){this.record(true,null,endpoint);throw new HttpError(404,'Entidad no localizada.');}
   if(!response.ok)throw new HttpError(response.status,'HTTP '+response.status,retryAfter(response.headers?.get('retry-after'),this.now()));
   phase='invalid-json';const value=await response.json();phase='invalid-shape';if(!valid(value))throw new HttpError(0,'Respuesta de '+this.providerName+' incompleta.');this.record(true,null,endpoint);return value;
  }catch(error){
   if(error?.status===404)throw error;
   const kind=['TimeoutError','AbortError'].includes(error?.name)?'timeout':phase;
   const err=error instanceof HttpError?error:new HttpError(0,'Error de '+this.providerName+': '+kind+'.',null,kind);
   this.record(false,err,endpoint);throw err;
  }
 }
}
