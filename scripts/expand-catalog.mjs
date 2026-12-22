import {MBID,assertNoRegression,validateCatalog,validateQueue,initialQueue,sha256,readJson} from './catalog-store.mjs';
import {MusicBrainzClient,HttpError,StopError} from './provider-client.mjs';
import {bestRelease} from './import-tracklists.mjs';

const DAY=86400000, HOUR=3600000, PAGE=24, MAX_QUEUED_NEW=96;
const iso=t=>new Date(t).toISOString(), due=(t,n)=>!t||Date.parse(t)<=n;
const state=()=>({blocked:false,nextEligibleAt:null,reason:null});
const mb=(type,id)=>'https://musicbrainz.org/'+type+'/'+id;
const str=v=>typeof v==='string'?v.trim():'';
const ready=(p,now)=>!p.blocked&&due(p.nextEligibleAt,now);
const stable=(id,seed='cartofonia-062')=>sha256(seed+':'+id);
const countryOf=a=>a.originStatus==='confirmed'&&a.countries.length===1?a.countries[0]:null;
const albumsOf=(c,id)=>c.albums.filter(a=>a.creditsComplete&&a.artistIds.length===1&&a.artistIds[0]===id).length;
function counts(c){const m={};for(const a of c.artists){const cc=countryOf(a);if(cc&&albumsOf(c,a.id))m[cc]=(m[cc]??0)+1;}return m;}
const artistRecord=({id,name,type,country,evidence,sources,metric=null})=>({id,name,type,countries:[country],originStatus:'confirmed',originEvidence:evidence,originSources:[mb('artist',id),...sources],listenerCount:metric?.listeners??null,listenCount:metric?.listens??null,notoriety:'unknown',popularitySource:metric?'https://listenbrainz.org/artist/'+id:null,...(metric?{popularityObservedAt:metric.observedAt}:{}),source:mb('artist',id)});
function albumRecord({id,title,year,artistId,artistCredit,genres=[],secondaryTypes,releaseId,verifiedAt,tracks=null}){
 const source=mb('release-group',id);
 return {id,title,year,artistIds:[artistId],artistCredit,creditsComplete:true,genres,genreEvidence:genres.length?[source]:[],languages:[],languageCoverage:'unknown',instrumental:'unknown',languageEvidence:[],instrumentalEvidence:[],source,dateSource:source,links:[],tracks:[],cover:null,enrichment:{albumTypeStatus:'confirmed',languageCandidates:[],noLyricsCandidates:[],trackReferences:[],notes:secondaryTypes.length?['Tipos secundarios: '+secondaryTypes.join(', ')]:[]},acquisition:{primaryType:'Album',secondaryTypes,officialReleaseId:releaseId,officialReleaseSource:mb('release',releaseId),verifiedAt},...(tracks??{})};
}
function appendAlbum(data,artist,album,cover=null){
 const c=data.catalog;
 const prior=c.artists.find(a=>a.id===artist.id);
 if(prior&&countryOf(prior)!==countryOf(artist))throw Error('Conflicto de origen para '+artist.id);
 if(c.albums.some(a=>a.id===album.id))return false;
 if(!prior)c.artists.push(artist);
 c.albums.push(album);
 data.queue.jobs[album.id]=initialQueue({albums:[album]}).jobs[album.id];
 if(cover)data.covers[album.id]=cover;
 return true;
}
export function applyEditorialSeeds(data,seeds){
 let added=0;const prior=structuredClone(data),known=new Set();
 for(const r of seeds.records){
  if(!MBID.test(r.artistId)||!MBID.test(r.albumId)||!MBID.test(r.releaseId)||!/^https:\/\//.test(r.originSource)||!str(r.name)||!str(r.title)||!str(r.originEvidence)||!Array.isArray(r.secondaryTypes)||!Array.isArray(r.genres)||known.has(r.albumId))throw Error('Semilla editorial inválida.');
  known.add(r.albumId);
  const existing=data.catalog.albums.find(a=>a.id===r.albumId);
  if(existing){if(!existing.artistIds.includes(r.artistId))throw Error('Conflicto de identidad editorial.');continue;}
  const a=artistRecord({id:r.artistId,name:r.name,type:'Group',country:r.country,evidence:r.originEvidence,sources:[r.originSource]});
  const album=albumRecord({id:r.albumId,title:r.title,year:r.year,artistId:r.artistId,artistCredit:r.name,genres:r.genres,secondaryTypes:r.secondaryTypes,releaseId:r.releaseId,verifiedAt:seeds.observedAt});
  added+=Number(appendAlbum(data,a,album,r.frontCover?'https://coverartarchive.org/release/'+r.releaseId+'/front-250':null));
 }
 validateCatalog(data.catalog,data.covers);validateQueue(data.queue,data.catalog);assertNoRegression(prior,data);return added;
}
function newJob(id,country,qid,kind,existing=false){return {id,country,qid,kind,stage:existing?'discography':'identity',existing,offset:0,nextAttemptAt:null,attempts:0,lastAttemptAt:null,reason:null};}
export function ensureExpansion(data,countries){
 const e=data.queue.expansion??={schemaVersion:1,countries:{},artists:{},groups:{},providers:{wikidata:state(),listenbrainz:state()},turn:0};
 for(const code of Object.keys(countries))e.countries[code]??={offset:0,nextAttemptAt:null,attempts:0,lastAttemptAt:null};
 for(const a of data.catalog.artists){const cc=countryOf(a);if(cc&&countries[cc]&&albumsOf(data.catalog,a.id)<10)e.artists[a.id]??=newJob(a.id,cc,null,null,true);}
 return e;
}
// Candidate evidence is strict: humans need citizenship AND birth country,
// groups need country of origin; conflicting claims and multiple IDs are excluded.
export function countryQuery(qid,offset){
 if(!/^Q[1-9]\d*$/.test(qid)||!Number.isInteger(offset)||offset<0)throw Error('Cursor Wikidata inválido.');
 return `SELECT DISTINCT ?item ?mbid ?kind WHERE {
 { ?item wdt:P495 wd:${qid}; wdt:P434 ?mbid.
   FILTER NOT EXISTS { ?item wdt:P31 wd:Q5 }
   FILTER NOT EXISTS { ?item wdt:P495 ?other FILTER(?other != wd:${qid}) }
   BIND("group" AS ?kind) }
 UNION
 { ?item wdt:P31 wd:Q5; wdt:P27 wd:${qid}; wdt:P19 ?birth; wdt:P434 ?mbid.
   ?birth wdt:P17 wd:${qid}.
   FILTER NOT EXISTS { ?item wdt:P27 ?other FILTER(?other != wd:${qid}) }
   FILTER NOT EXISTS { ?item wdt:P19 ?otherBirth FILTER(?otherBirth != ?birth) }
   FILTER NOT EXISTS { ?birth wdt:P17 ?otherCountry FILTER(?otherCountry != wd:${qid}) }
   BIND("person" AS ?kind) }
 FILTER NOT EXISTS { ?item wdt:P434 ?otherId FILTER(?otherId != ?mbid) }
 FILTER NOT EXISTS { ?otherItem wdt:P434 ?mbid FILTER(?otherItem != ?item) }
 } ORDER BY ?mbid ?item LIMIT ${PAGE} OFFSET ${offset}`;
}
export function acceptCandidates(e,catalog,rows,country){
 let added=0;
 for(const r of rows){
  const id=r.mbid?.value,qid=r.item?.value?.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1],kind=r.kind?.value;
  if(!MBID.test(id)||!qid||!['group','person'].includes(kind))continue;
  const existing=catalog.artists.find(a=>a.id===id);
  if(existing)continue;
  const old=e.artists[id];
  if(old){if(old.country!==country||old.qid!==qid||old.kind!==kind){old.stage='review';old.reason='Conflicto de identidad u origen entre candidatos.';}continue;}
  e.artists[id]=newJob(id,country,qid,kind);added++;
 }
 return added;
}
export function verifiedArtist(value,j){
 if(value?.id!==j.id||!str(value.name)||value.type!==(j.kind==='group'?'Group':'Person'))return null;
 if(value.country&&value.country!==j.country)return null;
 const areaCodes=value['begin-area']?.['iso-3166-1-codes'];
 if(Array.isArray(areaCodes)&&areaCodes.length&&(!areaCodes.includes(j.country)||areaCodes.length!==1))return null;
 const linked=value.relations?.filter(r=>r.type==='wikidata').map(r=>r.url?.resource?.match(/\/wiki\/(Q\d+)$/)?.[1]).filter(Boolean)??[];
 if(linked.some(v=>v!==j.qid))return null;
 return artistRecord({id:j.id,name:str(value.name),type:value.type,country:j.country,evidence:j.kind==='group'?'País de origen documentado en Wikidata (P495); identidad y tipo contrastados con MusicBrainz.':'Ciudadanía y país de nacimiento concordantes en Wikidata (P27/P19/P17); identidad contrastada con MusicBrainz.',sources:['https://www.wikidata.org/wiki/'+j.qid],metric:j.metric});
}
export function normalizeGroup(g,id){
 const credit=g?.['artist-credit'];
 if(!MBID.test(g?.id)||g['primary-type']!=='Album'||!str(g.title)||!Array.isArray(g['secondary-types'])||!g['secondary-types'].every(x=>str(x))||!Array.isArray(credit)||credit.length!==1||credit[0].artist?.id!==id)return null;
 const date=str(g['first-release-date']),year=/^\d{4}(?:-|$)/.test(date)?Number(date.slice(0,4)):null;
 return {id:g.id,title:str(g.title),year:year>=1000&&year<=2100?year:null,artistId:id,artistCredit:str(credit[0].name)||str(credit[0].artist.name),secondaryTypes:g['secondary-types'],genres:[...new Set((Array.isArray(g.genres)?g.genres:[]).filter(x=>str(x.name)&&Number.isInteger(x.count)&&x.count>0&&MBID.test(x.id)).map(x=>str(x.name)))]};
}
function officialRelease(releases,g){
 const list=releases.filter(r=>MBID.test(r.id)&&r.status==='Official'&&r['release-group']?.id===g.id&&str(r.title)&&Array.isArray(r['artist-credit'])&&r['artist-credit'].length===1&&r['artist-credit'][0].artist?.id===g.artistId);
 list.sort((a,b)=>(str(a.date)||'9999').localeCompare(str(b.date)||'9999')||a.id.localeCompare(b.id));
 return list[0]??null;
}
function markProvider(p,client,now){if(client.stopReason){p.blocked=client.blocked;p.nextEligibleAt=client.blocked?null:iso(client.retryAt??now+6*HOUR);p.reason=client.stopReason;}}
function failure(j,err,now){j.attempts=(j.attempts??0)+1;j.lastAttemptAt=iso(now);j.reason=err.message;j.nextAttemptAt=iso(Math.max(now+Math.min(14*DAY,18*HOUR*2**Math.min(j.attempts-1,5)),err.retryAt??0));}
function getCountryOrder(e,catalog,now){
 const c=counts(catalog);
 return Object.entries(e.countries).filter(([cc,j])=>(c[cc]??0)<10&&due(j.nextAttemptAt,now)&&Object.values(e.artists).filter(a=>a.country===cc&&!a.existing&&['identity','discography'].includes(a.stage)).length<12).sort((a,b)=>(c[a[0]]??0)-(c[b[0]]??0)||Date.parse(a[1].lastAttemptAt??'1970-01-01')-Date.parse(b[1].lastAttemptAt??'1970-01-01')||stable(a[0]).localeCompare(stable(b[0])));
}
function candidateOrder(a,b,turn){
 const measured=j=>Number.isInteger(j.metric?.listeners)&&j.metric.listeners>0;
 // Every third slot favors genuinely measured lesser presence; other slots
 // use a deterministic hash independent of streaming counts.
 if(turn%3===0){const d=Number(measured(b))-Number(measured(a));if(d)return d;if(measured(a)&&measured(b)&&a.metric.listeners!==b.metric.listeners)return a.metric.listeners-b.metric.listeners;}
 return stable(a.id).localeCompare(stable(b.id));
}
export function selectTask(e,catalog,now){
 const c=counts(catalog);
 // A pending group is finished before paging its artist further.
 const candidates=[];
 for(const a of Object.values(e.artists)){
  if(!['identity','discography'].includes(a.stage)||!due(a.nextAttemptAt,now))continue;
  const target=a.existing?10:5;
  if(!a.existing&&!albumsOf(catalog,a.id)&&(c[a.country]??0)>=10)continue;
  if(albumsOf(catalog,a.id)>=target){a.stage='done';continue;}
  const groups=Object.values(e.groups).filter(g=>g.artistId===a.id&&g.status==='pending');
  const g=groups.filter(g=>due(g.nextAttemptAt,now)).sort((a,b)=>Number(a.secondaryTypes.length>0)-Number(b.secondaryTypes.length>0)||stable(a.id).localeCompare(stable(b.id)))[0];
  if(g)candidates.push({a,g});else if(!groups.length&&!a.exhausted)candidates.push({a,g:null});else if(!groups.length){a.stage='done';}
 }
 // Finish candidate groups, then discographies, rather than accumulating
 // identities. Underrepresented countries and new artists remain preferred.
 // A periodic identity slot prevents discovery from becoming permanently starved.
 const identitySlot=e.turn%7===6&&candidates.some(x=>x.a.stage==='identity');
 const priority=x=>identitySlot?(x.a.stage==='identity'?0:1):x.g?0:x.a.stage==='discography'?1:2;
 candidates.sort((x,y)=>Number(x.a.existing)-Number(y.a.existing)||priority(x)-priority(y)||(c[x.a.country]??0)-(c[y.a.country]??0)||Date.parse(x.a.lastAttemptAt??'1970-01-01')-Date.parse(y.a.lastAttemptAt??'1970-01-01')||candidateOrder(x.a,y.a,e.turn));
 return candidates[0];
}
export async function expandCatalog(data,{client=new MusicBrainzClient(),wd=new MusicBrainzClient({baseUrl:'https://query.wikidata.org/sparql',providerName:'Wikidata',intervalMs:2000,maxRequests:3,budgetMs:60000}),lb=new MusicBrainzClient({baseUrl:'https://api.listenbrainz.org/1/',providerName:'ListenBrainz',intervalMs:2000,maxRequests:1,budgetMs:120000}),now=Date.now,resume=false,maxJobs=100,maxSteps=Math.max(1,Math.floor(maxJobs*2/3)),discoverCandidates=true,checkpoint=async()=>{},countries=null,seeds=null}={}){
 const prior=structuredClone(data);
 countries??=await readJson(new URL('../data/expansion-countries.json',import.meta.url));
 seeds??=await readJson(new URL('../data/expansion-seeds.json',import.meta.url));
 const report={editorialAdded:discoverCandidates?applyEditorialSeeds(data,seeds):0,candidatesAdded:0,artistsAdded:0,albumsAdded:0,review:0,steps:0};
 const e=ensureExpansion(data,countries);
 if(resume){data.queue.provider=state();for(const j of Object.values(data.queue.jobs))if(j.status==='blocked'){j.status='retry';j.nextAttemptAt=null;} }
 // Consume Wikidata separately even while MusicBrainz is cooling down.
 if(discoverCandidates&&ready(e.providers.wikidata,now())){
  const queued=Object.values(e.artists).filter(a=>!a.existing&&['identity','discography'].includes(a.stage)).length;
  const slots=Math.max(0,Math.floor((MAX_QUEUED_NEW-queued)/PAGE));
  for(const [country,j] of getCountryOrder(e,data.catalog,now()).slice(0,Math.min(slots,maxJobs<=12?1:3))){
   try{
    const q=countryQuery(countries[country],j.offset);
    const r=await wd.request('?'+new URLSearchParams({query:q,format:'json'}),v=>Array.isArray(v?.results?.bindings));
    const rows=r.results.bindings;
    report.candidatesAdded+=acceptCandidates(e,data.catalog,rows,country);
    j.offset=rows.length<PAGE?0:j.offset+PAGE;j.nextAttemptAt=rows.length<PAGE?iso(now()+30*DAY):iso(now()+DAY);j.lastAttemptAt=iso(now());j.attempts=0;j.reason=null;
   }catch(err){if(err instanceof StopError)break;if(!(err instanceof HttpError))throw err;failure(j,err,now());}
   markProvider(e.providers.wikidata,wd,now());if(wd.stopReason)break;
  }
 }
 // Batch metrics are optional; they do not classify fame or block discovery.
 if(discoverCandidates&&ready(e.providers.listenbrainz,now())){
  const list=Object.values(e.artists).filter(a=>a.stage==='identity'&&!a.metric&&due(a.metricNext,now())).sort((a,b)=>stable(a.id).localeCompare(stable(b.id))).slice(0,25);
  if(list.length){
   try{
    const r=await lb.request('popularity/artist',v=>Array.isArray(v),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({artist_mbids:list.map(a=>a.id)})});
    for(const a of list){const m=r.find(x=>x.artist_mbid===a.id);
     if(Number.isInteger(m?.total_user_count)&&m.total_user_count>=0&&Number.isInteger(m.total_listen_count)&&m.total_listen_count>=0)a.metric={listeners:m.total_user_count,listens:m.total_listen_count,observedAt:iso(now())};
     else a.metricNext=iso(now()+30*DAY);
    }
   }catch(err){if(!(err instanceof HttpError||err instanceof StopError))throw err;for(const a of list)a.metricNext=iso(Math.max(now()+DAY,err.retryAt??0));}
   markProvider(e.providers.listenbrainz,lb,now());
  }
 }
 const originalLimit=client.maxRequests;
 // One shared MB rate limiter. Reserve at least one third for existing lists.
 client.maxRequests=Math.min(originalLimit,client.requests+Math.max(1,Math.floor(Math.min(originalLimit,maxJobs*2)*2/3)));
 try{
  if(ready(data.queue.provider,now())){
   while(report.steps<maxSteps&&!client.stopReason){
    const task=selectTask(e,data.catalog,now());if(!task)break;
    const {a,g}=task,j=g??a;
    try{
     if(a.stage==='identity'){
      const r=await client.request('artist/'+a.id+'?inc=url-rels&fmt=json',v=>MBID.test(v?.id)&&str(v.name));
      const normalized=verifiedArtist(r,a);
      if(!normalized){a.stage='review';a.reason='Identidad, tipo u origen contradictorio.';report.review++;}
      else{a.artist=normalized;a.stage='discography';}
     }else if(g){
      const offset=g.releaseOffset??0;
      let r;
      if(g.editionHint){
       const hint=g.editionHint;
       try{
        const edition=await client.request('release/'+hint.releaseId+'?inc=recordings+release-groups+artist-credits&fmt=json',v=>v?.id===hint.releaseId);
        if(officialRelease([edition],g))r={releases:[edition]};
       }catch(err){if(err.status!==404)throw err;}
       delete g.editionHint;
      }
      r??=await client.request('release?release-group='+g.id+'&limit=5&offset='+offset+'&status=official&inc=recordings+release-groups+artist-credits&fmt=json',v=>Array.isArray(v?.releases));
      const official=officialRelease(r.releases,g);
      const artist=data.catalog.artists.find(v=>v.id===a.id)??a.artist;
      if(!official&&r.releases.length&&Number.isInteger(r['release-count'])&&offset+r.releases.length<r['release-count']){g.releaseOffset=offset+r.releases.length;g.reason='Continuar búsqueda de ediciones.';}
      else if(!official||!artist){g.status='review';g.reason='No se verificó una edición oficial con crédito concordante.';report.review++;}
      else{
       const candidates=r.releases.filter(r=>officialRelease([r],g));
       const tracks=bestRelease(candidates,g.id,g.artistCredit);
       const edition=tracks?candidates.find(r=>r.id===tracks.trackEdition.releaseId):official;
       const album=albumRecord({...g,releaseId:edition.id,verifiedAt:iso(now()),tracks});
       const wasNew=!data.catalog.artists.some(v=>v.id===artist.id);
       if(appendAlbum(data,artist,album,edition['cover-art-archive']?.front===true?'https://coverartarchive.org/release/'+edition.id+'/front-250':null)){report.albumsAdded++;if(wasNew)report.artistsAdded++;}
       g.status='done';g.reason=null;delete g.releaseOffset;
      }
     }else{
      const r=await client.request('release-group?artist='+a.id+'&type=album&limit=25&offset='+a.offset+'&inc=artist-credits+genres&fmt=json',v=>Array.isArray(v?.['release-groups'])&&Number.isInteger(v['release-group-count']));
      const rows=r['release-groups'];
      for(const row of rows){
       const item=normalizeGroup(row,a.id);
       if(!item||!item.artistCredit){report.review++;continue;}
       if(!data.catalog.albums.some(v=>v.id===item.id)&&!e.groups[item.id])e.groups[item.id]={...item,status:'pending',nextAttemptAt:null,attempts:0,lastAttemptAt:null,reason:null};
      }
      a.offset+=rows.length;a.exhausted=rows.length===0||a.offset>=r['release-group-count'];
     }
     j.attempts=(j.attempts??0)+1;j.lastAttemptAt=iso(now());j.nextAttemptAt=null;
    }catch(err){
     if(err instanceof StopError)break;
     if(!(err instanceof HttpError))throw err;
     if(err.status===404){if(g)g.status='review';else a.stage='review';j.reason='Identidad o grupo no localizado; revisión.';report.review++;}
     else failure(j,err,now());
    }
    a.lastAttemptAt=iso(now());e.turn++;report.steps++;
    markProvider(data.queue.provider,client,now());
    if(report.steps%10===0){assertNoRegression(prior,data);await checkpoint(data);}
   }
  }
 }finally{client.maxRequests=originalLimit;}
 validateCatalog(data.catalog,data.covers);validateQueue(data.queue,data.catalog);assertNoRegression(prior,data);
 return {...report,requests:{musicbrainz:client.requests,wikidata:wd.requests,listenbrainz:lb.requests},providerErrors:{musicbrainz:client.errors,wikidata:wd.errors,listenbrainz:lb.errors},pendingCandidates:Object.values(e.artists).filter(a=>!a.existing&&['identity','discography'].includes(a.stage)).length,pendingGroups:Object.values(e.groups).filter(g=>g.status==='pending').length,reviewArtists:Object.values(e.artists).filter(a=>a.stage==='review').length,reviewGroups:Object.values(e.groups).filter(g=>g.status==='review').length,countryCoverage:counts(data.catalog),musicbrainzPause:data.queue.provider.reason,diagnostics:{wikidata:wd.diagnostics,listenbrainz:lb.diagnostics}};
}
