export type OriginStatus = 'confirmed'|'ambiguous'|'unknown';
export type Notoriety = 'recognized'|'little-known'|'underground'|'intermediate'|'unknown';
export type Artist = {id:string;name:string;type:string;countries:string[];originStatus:OriginStatus;originEvidence:string;originSources:string[];listenerCount:number|null;listenCount:number|null;notoriety:Notoriety;popularitySource:string|null;popularityObservedAt?:string;notorietyReview?:{decision:string;source:string;note:string};notorietyEvidence?:{method:string;country:string;cohortSize:number;percentile:number;listeners:number};source:string};
export type Track = {position:number;title:string;durationMs?:number;disc?:number;number?:string;artistCredit?:string};
export type TrackEdition = {releaseId:string;title:string;date:string;country?:string};
export type Album = {id:string;title:string;year:number|null;artistIds:string[];artistCredit:string;creditsComplete:boolean;genres:string[];genreEvidence:string[];languages:string[];languageCoverage:'complete'|'partial'|'unknown';instrumental:'confirmed'|'not-instrumental'|'mixed'|'unknown';languageEvidence:string[];instrumentalEvidence:string[];source:string;dateSource:string;links:{platform:string;kind:string;url:string;label:string}[];tracks:Track[];trackSource?:string;trackEdition?:TrackEdition;cover:string|null;acquisition?:{primaryType:'Album';secondaryTypes:string[];officialReleaseId:string;officialReleaseSource:string;verifiedAt:string};enrichment?:{albumTypeStatus:string;languageCandidates:{code:string;source:string;scope:string;track?:string}[];noLyricsCandidates:string[];trackReferences:string[];notes:string[]}};
export type Catalog = {schemaVersion:number;date:string;kind:string;licenseNote:string;artists:Artist[];albums:Album[]};
export type Filters = {countries?:string[];decades?:number[];genres?:string[];languages?:string[];notoriety?:Notoriety[];mode?:'albums'|'artists';sort?:'discover'|'year'|'alpha'|'least-known'|'random';seed?:string;offset?:number;limit?:number};
export const GENRE_PARENTS:Record<string,string[]> = {
  'folk rock':['folk','rock'],'progressive folk':['folk'],'nueva cancion chilena':['folk'],'nueva cancion':['folk'],'rock andino':['rock','folk'],
  'progressive rock':['rock'],'psychedelic rock':['rock'],'art rock':['rock'],'classic rock':['rock'],'latin rock':['rock'],'hard rock':['rock'],'blues rock':['rock','blues'],'experimental rock':['rock'],'krautrock':['rock'],'pop rock':['rock','pop'],
  'afro-cuban jazz':['jazz'],'jazz-funk':['jazz','funk'],'smooth jazz':['jazz'],'post-bop':['jazz'],'ethio-jazz':['jazz'],'ethio jazz':['jazz'],'jazz fusion':['jazz'],'afro-jazz':['jazz'],'free jazz':['jazz'],'samba jazz':['jazz'],
  'synth-pop':['electronic','pop'],'synthpop':['electronic','pop'],'electropop':['electronic','pop'],'techno':['electronic'],'ambient':['electronic'],'electronic music':['electronic'],'new wave':['rock','pop'],
  'acid rock':['rock'],'symphonic prog':['rock'],'ambient house':['electronic'],'ambient techno':['electronic'],'progressive electronic':['electronic'],'psychedelic pop':['pop'],'tropicalia':['latin'],'mpb':['latin'],'musica criolla':['latin'],'bossa nova':['latin','jazz'],'samba':['latin'],'samba rock':['latin','rock'],'afrobeat':['world'],'desert blues':['blues','world']
};
export const normalize=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase();
export function genreKeys(genres:string[]):string[] {
  const keys=new Set<string>();
  for(const g of genres){const key=normalize(g);keys.add(key);for(const parent of GENRE_PARENTS[key]??[])keys.add(parent);}
  return [...keys];
}
const intersects=<T,>(a:T[],b:T[])=>a.some(v=>b.includes(v));
export const decade=(year:number|null)=>year===null?null:Math.floor(year/10)*10;
export function countriesOf(album:Album,artists:Map<string,Artist>):string[]|null {
  if(!album.creditsComplete||!album.artistIds.length)return null;
  const credited=album.artistIds.map(id=>artists.get(id));
  if(credited.some(a=>!a||a.originStatus!=='confirmed'||!a.countries.length))return null;
  return [...new Set(credited.flatMap(a=>a!.countries))];
}
export function matches(album:Album, artists:Map<string,Artist>, f:Filters):boolean {
  if(f.countries?.length){const c=countriesOf(album,artists);if(!c||!c.every(v=>f.countries!.includes(v)))return false;}
  if(f.decades?.length){const d=decade(album.year);if(d===null||!f.decades.includes(d))return false;}
  if(f.genres?.length&&!intersects(genreKeys(album.genres),f.genres.map(normalize)))return false;
  if(f.languages?.length&&!f.languages.some(l=>l==='instrumental'?album.instrumental==='confirmed':album.languages.includes(l)))return false;
  if(f.notoriety?.length){
    if(!album.creditsComplete||!album.artistIds.length||!album.artistIds.every(id=>{const n=artists.get(id)?.notoriety;return n&&n!=='unknown'&&f.notoriety!.includes(n);}))return false;
  }
  return true;
}
export function hash(s:string):number {let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
const stable=(a:string,b:string)=>a.localeCompare(b,'es',{sensitivity:'base'})||a.localeCompare(b);
function randomOrder<T extends {id:string}>(items:T[],seed:string):T[]{return [...items].sort((a,b)=>hash(seed+':'+a.id)-hash(seed+':'+b.id)||stable(a.id,b.id));}
export function diverseOrder(albums:Album[],artists:Map<string,Artist>,seed:string):Album[]{
  const byArtist=new Map<string,Album[]>();
  for(const a of randomOrder(albums,seed)){const key=a.artistIds[0]??a.id;const list=byArtist.get(key)??[];list.push(a);byArtist.set(key,list);}
  const byCountry=new Map<string,string[]>();
  for(const artistId of byArtist.keys()){const a=artists.get(artistId);const key=a?.originStatus==='confirmed'?a.countries[0]??'?':'?';const list=byCountry.get(key)??[];list.push(artistId);byCountry.set(key,list);}
  const countryOrder=[...byCountry.keys()].sort((a,b)=>hash(seed+a)-hash(seed+b)||stable(a,b));
  const result:Album[]=[];
  let remaining=albums.length;
  while(remaining>0){for(const c of countryOrder){const order=byCountry.get(c)!;const id=order.shift();if(!id)continue;const list=byArtist.get(id)!;result.push(list.shift()!);remaining--;if(list.length)order.push(id);}}
  return result;
}
export function rankNotoriety(artists:Artist[],minimum=20):Artist[]{
  const measured=artists.map(a=>a.listenerCount).filter((n):n is number=>Number.isInteger(n)&&n!>0).sort((a,b)=>a-b);
  if(measured.length<minimum)return artists.map(a=>({...a,notoriety:'unknown'}));
  const lower=measured[Math.floor((measured.length-1)*.2)],upper=measured[Math.ceil((measured.length-1)*.8)];
  if(lower===upper)return artists.map(a=>({...a,notoriety:'unknown'}));
  return artists.map(a=>({...a,notoriety:a.listenerCount===null||a.listenerCount<=0?'unknown':a.listenerCount<=lower?'underground':a.listenerCount>=upper?'recognized':'little-known'}));
}
function minListeners(album:Album,artists:Map<string,Artist>):number{
  if(!album.creditsComplete||!album.artistIds.length)return Number.POSITIVE_INFINITY;
  const vals=album.artistIds.map(id=>artists.get(id)?.listenerCount);
  return vals.some(x=>x==null||x<=0)?Number.POSITIVE_INFINITY:Math.max(...vals as number[]);
}
export function eligibleAlbums(catalog:Catalog,f:Filters):Album[]{const artists=new Map(catalog.artists.map(a=>[a.id,a]));return catalog.albums.filter(a=>matches(a,artists,f));}
export function discover(catalog:Catalog,f:Filters={},preselected?:Album[]){
  const artists=new Map(catalog.artists.map(a=>[a.id,a]));
  const pool=preselected??eligibleAlbums(catalog,f);const sort=f.sort??'discover',seed=f.seed??'cartofonia';
  const sorted=sort==='discover'?diverseOrder(pool,artists,seed):sort==='random'?randomOrder(pool,seed):[...pool].sort((a,b)=>{
    const diff=sort==='year'?(a.year??Infinity)-(b.year??Infinity):sort==='alpha'?stable(a.title,b.title):minListeners(a,artists)-minListeners(b,artists);
    return diff||stable(a.id,b.id);
  });
  const offset=Math.max(0,f.offset??0),limit=Math.min(100,Math.max(1,f.limit??24));
  if(f.mode==='artists'){
    const seen=new Map<string,{artist:Artist;matchingAlbums:number;firstMatchedYear:number|null}>();
    for(const a of sorted)for(const id of a.artistIds){const artist=artists.get(id);if(!artist)continue;const prev=seen.get(id);if(prev){prev.matchingAlbums++;if(a.year!==null)prev.firstMatchedYear=Math.min(prev.firstMatchedYear??Infinity,a.year);}else seen.set(id,{artist,matchingAlbums:1,firstMatchedYear:a.year});}
    let items=[...seen.values()];
    if(sort==='alpha')items.sort((a,b)=>stable(a.artist.name,b.artist.name)||stable(a.artist.id,b.artist.id));
    if(sort==='year')items.sort((a,b)=>(a.firstMatchedYear??Infinity)-(b.firstMatchedYear??Infinity)||stable(a.artist.id,b.artist.id));
    if(sort==='least-known')items.sort((a,b)=>((a.artist.listenerCount??0)>0?a.artist.listenerCount!:Infinity)-((b.artist.listenerCount??0)>0?b.artist.listenerCount!:Infinity)||stable(a.artist.id,b.artist.id));
    if(sort==='random')items=randomOrder(items.map(v=>({...v,id:v.artist.id})),seed);
    return {mode:'artists' as const,total:items.length,offset,limit,items:items.slice(offset,offset+limit)};
  }
  return {mode:'albums' as const,total:sorted.length,offset,limit,items:sorted.slice(offset,offset+limit)};
}
export function showcase(catalog:Catalog,seed:string){
  const countries=[...new Set(catalog.artists.flatMap(a=>a.countries))].filter(c=>eligibleAlbums(catalog,{countries:[c]}).length>=2);
  const decades=[...new Set(catalog.albums.map(a=>decade(a.year)).filter((d):d is number=>d!==null))];
  const c=countries.sort((a,b)=>hash(seed+a)-hash(seed+b))[0],d=decades.sort((a,b)=>hash(seed+a)-hash(seed+b))[0];
  const genre=[...new Set(catalog.albums.flatMap(a=>a.genres))].filter(g=>eligibleAlbums(catalog,{genres:[g]}).length>=2).sort((a,b)=>hash(seed+a)-hash(seed+b))[0];
  const modules=[
    {id:'hidden',label:'Joyas ocultas',filters:{notoriety:['underground','little-known'] as Notoriety[]}},
    {id:'country',label:'País inesperado',filters:c?{countries:[c]}:null},
    {id:'culture',label:'Exploración cultural',filters:genre?{genres:[genre]}:null},
    {id:'time',label:'Viaje temporal',filters:d!==undefined?{decades:[d]}:null},
  ];
  return modules.map(m=>({...m,available:!!m.filters&&eligibleAlbums(catalog,m.filters).length>0,total:m.filters?eligibleAlbums(catalog,m.filters).length:0}));
}
export function coverage(c:Catalog){
  const a=new Map(c.artists.map(a=>[a.id,a]));const n=c.albums.length;
  const count=(fn:(a:Album)=>boolean)=>c.albums.filter(fn).length;
  return {albums:n,artists:c.artists.length,confirmedOrigins:c.artists.filter(a=>a.originStatus==='confirmed').length,countries:[...new Set(c.artists.flatMap(a=>a.countries))].sort(),albumCountry:count(v=>!!countriesOf(v,a)),year:count(v=>v.year!==null),genres:count(v=>v.genres.length>0),language:count(v=>v.languages.length>0),instrumentalKnown:count(v=>v.instrumental!=='unknown'),instrumentalConfirmed:count(v=>v.instrumental==='confirmed'),popularityMeasured:c.artists.filter(v=>v.listenerCount!==null).length,notorietyClassified:c.artists.filter(v=>v.notoriety!=='unknown').length,exactAlbumLinks:count(v=>v.links.some(l=>l.kind==='exact-album')),tracklists:count(v=>v.tracks.length>0)};
}
