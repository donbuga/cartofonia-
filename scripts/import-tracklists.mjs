const ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const str=v=>typeof v==='string'?v.trim():'';
const positive=v=>Number.isInteger(v)&&v>0;
const credit=values=>Array.isArray(values)?values.map(a=>(str(a.name)||str(a.artist?.name))+(typeof a.joinphrase==='string'?a.joinphrase:'')).join('').trim():'';

export function normalizeRelease(release,groupId,albumArtist){
 if(!release||!ID.test(release.id)||release['release-group']?.id!==groupId||!Array.isArray(release.media)||!release.media.length)return null;
 if(String(release.status??'').toLowerCase()!=='official'||!str(release.title))return null;
 const tracks=[];
 for(const medium of [...release.media].sort((a,b)=>(a.position??0)-(b.position??0))){
  if(!positive(medium.position)||!Array.isArray(medium.tracks))return null;
  if(!positive(medium['track-count'])||medium['track-count']!==medium.tracks.length)return null;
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

