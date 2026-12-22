// CC0 structured metadata. Exact MBIDs and explicit edition relationships only.
// Never infer an official release, an artist's identity, or lyrics from Wikidata.
import {MBID,assertNoRegression,validateQueue} from './catalog-store.mjs';
import {HttpError,StopError} from './provider-client.mjs';
const DAY=86400000,HOUR=3600000,LIMIT=16,MAX_ROWS=1200;
const iso=t=>new Date(t).toISOString(),due=(t,n)=>!t||Date.parse(t)<=n;
const str=v=>typeof v==='string'?v.trim():'';
const qid=v=>v?.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1];
const value=(row,key)=>row[key]?.value;
export function editionQuery(targets){
 if(!targets.length||targets.length>LIMIT||targets.some(t=>!MBID.test(t.id)||!MBID.test(t.artistId)))throw Error('Identidades inválidas para Wikidata.');
 const pairs=targets.map(t=>'("'+t.id+'" "'+t.artistId+'")').join(' ');
 return `SELECT DISTINCT ?groupId ?artistId ?group ?edition ?releaseId ?count ?statement ?position ?track ?title ?editionTitle WHERE {
 VALUES (?groupId ?artistId) { ${pairs} }
 ?group wdt:P436 ?groupId; wdt:P175 ?performer.
 ?performer wdt:P434 ?artistId.
 FILTER NOT EXISTS { ?group wdt:P436 ?other FILTER(?other != ?groupId) }
 FILTER NOT EXISTS { ?otherGroup wdt:P436 ?groupId FILTER(?otherGroup != ?group) }
 FILTER NOT EXISTS { ?group wdt:P175 ?otherArtist FILTER(?otherArtist != ?performer) }
 FILTER NOT EXISTS { ?performer wdt:P434 ?otherArtistId FILTER(?otherArtistId != ?artistId) }
 { ?edition wdt:P629 ?group; wdt:P5813 ?releaseId. }
 UNION { ?edition wdt:P436 ?groupId; wdt:P5813 ?releaseId. }
 FILTER NOT EXISTS { ?edition wdt:P629 ?otherParent FILTER(?otherParent != ?group) }
 FILTER NOT EXISTS { ?edition wdt:P5813 ?otherRelease FILTER(?otherRelease != ?releaseId) }
 FILTER NOT EXISTS { ?otherEdition wdt:P5813 ?releaseId FILTER(?otherEdition != ?edition) }
 FILTER NOT EXISTS { ?edition wdt:P175 ?otherArtist FILTER(?otherArtist != ?performer) }
 OPTIONAL { ?edition wdt:P2635 ?count. }
 OPTIONAL { ?edition wdt:P1476 ?editionTitle. }
 OPTIONAL {
   ?edition p:P658 ?statement.
   ?statement ps:P658 ?track; wikibase:rank ?rank.
   FILTER(?rank != wikibase:DeprecatedRank)
   OPTIONAL { ?statement pq:P1545 ?position. }
   OPTIONAL { ?track wdt:P1476 ?title. }
 }
 } LIMIT ${MAX_ROWS}`;
}
function completeTracklist(rows,album,releaseId,editionId){
 // Only already verified official editions may be published independently.
 if(album.acquisition?.officialReleaseId!==releaseId||rows.some(r=>value(r,'edition')===value(r,'group')))return null;
 const counts=new Set(rows.map(r=>value(r,'count')));
 if(counts.size!==1)return null;
 const total=Number([...counts][0]);if(!Number.isInteger(total)||total<1||total>300)return null;
 const byStatement=new Map(),titles=new Set(rows.map(r=>str(value(r,'editionTitle'))).filter(Boolean));
 if(titles.size>1)return null;
 for(const r of rows){
  const statement=value(r,'statement'),position=value(r,'position'),title=str(value(r,'title'));
  if(!statement||!qid(value(r,'track'))||!/^([1-9]\d*)$/.test(position??'')||!title)return null;
  const t={position:Number(position),number:position,title};
  const old=byStatement.get(statement);
  if(old&&JSON.stringify(old)!==JSON.stringify(t))return null;
  byStatement.set(statement,t);
 }
 const tracks=[...byStatement.values()].sort((a,b)=>a.position-b.position);
 if(tracks.length!==total||tracks.some((t,i)=>t.position!==i+1))return null;
 return {tracks,trackSource:'https://www.wikidata.org/wiki/'+editionId,trackEdition:{releaseId,title:[...titles][0]??album.title,date:'',provider:'wikidata',wikidataId:editionId}};
}
export function applyEditionRows(data,targets,rows){
 const report={hints:0,tracklists:0,rows:rows.length};
 if(rows.length>=MAX_ROWS)return report; // no interpretation of a truncated response
 const prior=structuredClone(data);
 for(const t of targets){
  const matches=rows.filter(r=>value(r,'groupId')===t.id&&value(r,'artistId')===t.artistId);
  const valid=matches.filter(r=>qid(value(r,'group'))&&qid(value(r,'edition'))&&MBID.test(value(r,'releaseId')));
  const groups=new Set(valid.map(r=>value(r,'group')));
  if(groups.size!==1||valid.length!==matches.length)continue;
  const editions=new Map();
  for(const r of valid){const id=value(r,'releaseId'),arr=editions.get(id)??[];arr.push(r);editions.set(id,arr);}
  const candidates=[...editions.entries()].filter(([,arr])=>new Set(arr.map(r=>value(r,'edition'))).size===1).sort(([a],[b])=>a.localeCompare(b));
  const album=data.catalog.albums.find(a=>a.id===t.id);
  if(album&&(!album.creditsComplete||album.artistIds.length!==1||album.artistIds[0]!==t.artistId))continue;
  const job=album?data.queue.jobs[t.id]:data.queue.expansion.groups[t.id];
  if(!job||!candidates.length||album?.tracks.length)continue;
  // Direct lookup hint ONLY; MusicBrainz still validates identity and official status.
  const preferred=candidates.find(([id])=>id===album?.acquisition?.officialReleaseId)??candidates[0];
  const [releaseId,editionRows]=preferred,editionId=qid(value(editionRows[0],'edition'));
  if(!job.editionHint){job.editionHint={releaseId,wikidataId:editionId};report.hints++;}
  if(album){
   const entry=completeTracklist(editionRows,album,releaseId,editionId);
   if(entry){Object.assign(album,entry);job.status='done';job.nextAttemptAt=null;job.reason=null;delete job.releaseOffset;delete job.editionHint;report.tracklists++;}
  }
 }
 assertNoRegression(prior,data);validateQueue(data.queue,data.catalog);return report;
}
export async function discoverEditions(data,{wd,now=Date.now,maxJobs=100}){
 const exp=data.queue.expansion,p=exp.providers.wikidata;
 const report={targets:0,hints:0,tracklists:0,rows:0};
 if(p.blocked||!due(p.nextEligibleAt,now()))return report;
 const targets=[];
 for(const a of data.catalog.albums){
  const j=data.queue.jobs[a.id];
  if(!a.tracks.length&&a.creditsComplete&&a.artistIds.length===1&&due(j.wikidataNext,now()))targets.push({id:a.id,artistId:a.artistIds[0],job:j,priority:a.acquisition?0:2});
 }
 for(const g of Object.values(exp.groups))if(g.status==='pending'&&due(g.wikidataNext,now()))targets.push({id:g.id,artistId:g.artistId,job:g,priority:1});
 targets.sort((a,b)=>a.priority-b.priority||a.id.localeCompare(b.id));
 const batch=targets.slice(0,Math.min(LIMIT,maxJobs));if(!batch.length)return report;
 report.targets=batch.length;
 try{
  const result=await wd.request('?'+new URLSearchParams({query:editionQuery(batch),format:'json'}),v=>Array.isArray(v?.results?.bindings));
  Object.assign(report,applyEditionRows(data,batch,result.results.bindings));
  for(const t of batch)t.job.wikidataNext=iso(now()+30*DAY);
 }catch(e){
  if(!(e instanceof HttpError||e instanceof StopError))throw e;
  for(const t of batch)t.job.wikidataNext=iso(Math.max(now()+DAY,e.retryAt??0));
 }
 if(wd.stopReason){p.blocked=wd.blocked;p.nextEligibleAt=wd.blocked?null:iso(wd.retryAt??now()+6*HOUR);p.reason=wd.stopReason;}
 return report;
}
