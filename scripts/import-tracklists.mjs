import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const str=v=>typeof v==='string'?v.trim():'';
const positive=v=>Number.isInteger(v)&&v>0;
const credit=values=>Array.isArray(values)?values.map(a=>(str(a.name)||str(a.artist?.name))+(typeof a.joinphrase==='string'?a.joinphrase:'')).join('').trim():'';

export function normalizeRelease(release,groupId,albumArtist){
 if(!release||!ID.test(release.id)||release['release-group']?.id!==groupId||!Array.isArray(release.media)||!release.media.length)return null;
 if(release.status&&!['official'].includes(String(release.status).toLowerCase()))return null;
 const tracks=[];
 for(const medium of [...release.media].sort((a,b)=>(a.position??0)-(b.position??0))){
  if(!positive(medium.position)||!Array.isArray(medium.tracks))return null;
  if(Number.isInteger(medium['track-count'])&&medium['track-count']!==medium.tracks.length)return null;
  for(const t of [...medium.tracks].sort((a,b)=>a.position-b.position)){
   const title=str(t.title)||str(t.recording?.title);
   if(!title||!positive(t.position))return null;
   const duration=t.length??t.recording?.length;
   const artistCredit=credit(t['artist-credit'])||credit(t.recording?.['artist-credit'])||albumArtist;
   tracks.push({position:t.position,disc:medium.position,number:str(t.number)||String(t.position),title,artistCredit,...(positive(duration)?{durationMs:duration}:{})});
  }
 }
 if(!tracks.length)return null;
 const positions=new Set(tracks.map(t=>t.disc+':'+t.position));
 if(positions.size!==tracks.length)return null;
 return {tracks,trackSource:'https://musicbrainz.org/release/'+release.id,trackEdition:{releaseId:release.id,title:str(release.title),date:str(release.date),...(str(release.country)?{country:str(release.country)}:{})}};
}

export function bestRelease(releases,groupId,artist){
 const all=(Array.isArray(releases)?releases:[]).map(r=>({r,result:normalizeRelease(r,groupId,artist)})).filter(v=>v.result);
 // Dated official editions are preferred; avoid guessing an original pressing.
 all.sort((a,b)=>Number(b.r.status==='Official')-Number(a.r.status==='Official')||(str(a.r.date)||'9999').localeCompare(str(b.r.date)||'9999')||a.r.id.localeCompare(b.r.id));
 return all[0]?.result??null;
}

export function coverRelease(url){
 const hit=typeof url==='string'?url.match(/^https:\/\/coverartarchive\.org\/release\/([0-9a-f-]{36})\/front-250$/i):null;
 return hit&&ID.test(hit[1])?hit[1]:null;
}

class HttpError extends Error{
 constructor(status,path){super('HTTP '+status+' '+path);this.status=status;}
}

async function main(){
 const catalogPath=resolve('public/data/catalog.json'),cachePath=resolve('.cache/tracklists-v1.json');
 const catalog=JSON.parse(await readFile(catalogPath,'utf8'));
 const covers=JSON.parse(await readFile('public/data/covers.json','utf8'));
 let cache={};try{cache=JSON.parse(await readFile(cachePath,'utf8'));}catch{}
 const requested=catalog.albums.length;
 const deadline=Date.now()+12*60*1000;
 let nextRequest=0,added=0,errors=0,consecutiveErrors=0,changed=false,attempted=0;
 const save=async()=>{await mkdir(dirname(cachePath),{recursive:true});await writeFile(cachePath+'.tmp',JSON.stringify(cache,null,2)+'\n');await rename(cachePath+'.tmp',cachePath);};
 async function request(path){
  for(let attempt=0;attempt<3;attempt++){
   if(Date.now()>deadline)throw Error('Tiempo máximo de importación alcanzado.');
   await sleep(Math.max(0,nextRequest-Date.now()));nextRequest=Date.now()+1250;
   const response=await fetch('https://musicbrainz.org/ws/2/'+path,{headers:{'User-Agent':'Cartofonia/0.5.0 (https://github.com/donbuga/cartofonia-/issues)','Accept':'application/json'},signal:AbortSignal.timeout(18000)});
   if(response.ok)return await response.json();
   if([429,502,503,504].includes(response.status)&&attempt<2){
    const hint=response.headers.get('retry-after');const seconds=Number(hint);const retry=hint&&Number.isFinite(seconds)?seconds*1000:hint?Date.parse(hint)-Date.now():0;
    const pause=Math.max(4000*2**attempt,Number.isFinite(retry)?retry:0);
    if(Date.now()+pause>deadline)throw new HttpError(response.status,path);
    await sleep(pause);continue;
   }
   throw new HttpError(response.status,path);
  }
 }
 const validCache=(v,a)=>v?.trackEdition&&ID.test(v.trackEdition.releaseId)&&v.trackSource==='https://musicbrainz.org/release/'+v.trackEdition.releaseId&&Array.isArray(v.tracks)&&v.tracks.length>0&&v.tracks.every(t=>positive(t.position)&&positive(t.disc)&&str(t.title))&&v.groupId===a.id;
 for(const a of catalog.albums){
  if(a.tracks?.length)continue;
  const cached=cache[a.id];
  if(validCache(cached,a)){Object.assign(a,{tracks:cached.tracks,trackSource:cached.trackSource,trackEdition:cached.trackEdition});continue;}
  if(!ID.test(a.id))continue;
  if(Date.now()>deadline||consecutiveErrors>=4){console.warn('Se detuvo la importación; se conservan los datos disponibles.');break;}
  attempted++;
  try{
   let entry=null;
   const release=coverRelease(covers[a.id]);
   if(release){
    try{
     const response=await request('release/'+release+'?inc=recordings+release-groups+artist-credits&fmt=json');
     entry=normalizeRelease(response,a.id,a.artistCredit);
    }catch(e){if(e.status!==404)throw e;}
   }
   if(!entry){
    const response=await request('release?release-group='+a.id+'&limit=15&status=official&inc=recordings+release-groups+artist-credits&fmt=json');
    entry=bestRelease(response.releases,a.id,a.artistCredit);
   }
   consecutiveErrors=0;
   if(entry){
    cache[a.id]={...entry,groupId:a.id};Object.assign(a,entry);added++;changed=true;
    if(added%10===0)await save();
   }
   if(attempted%20===0)console.log('Progreso: '+attempted+' solicitudes de álbum procesadas; '+added+' nuevas listas.');
  }catch(error){
   errors++;consecutiveErrors++;
   console.warn('No se pudo documentar '+a.id+': '+String(error.message).slice(0,150));
   if(error.status===403){console.warn('Acceso denegado por el proveedor. Se detiene la importación.');break;}
  }
 }
 // Reapply all valid cached entries even if a network failure ended the loop early.
 for(const a of catalog.albums){const v=cache[a.id];if(!a.tracks?.length&&validCache(v,a))Object.assign(a,{tracks:v.tracks,trackSource:v.trackSource,trackEdition:v.trackEdition});}
 if(changed)await save();
 const total=catalog.albums.filter(a=>a.tracks?.length).length;
 const songs=catalog.albums.reduce((n,a)=>n+(a.tracks?.length??0),0);
 await writeFile(catalogPath,JSON.stringify(catalog,null,2)+'\n');
 const summary='Listas documentadas: '+total+'/'+requested+' álbumes · '+songs+' pistas · '+added+' nuevas listas · '+errors+' errores de consulta.';
 console.log(summary);
 if(process.env.GITHUB_OUTPUT)await writeFile(process.env.GITHUB_OUTPUT,'changed='+changed+'\ntracklists='+total+'\n',{flag:'a'});
 if(process.env.GITHUB_STEP_SUMMARY)await writeFile(process.env.GITHUB_STEP_SUMMARY,'### Cobertura de canciones\n\n'+summary+'\n',{flag:'a'});
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))await main();
