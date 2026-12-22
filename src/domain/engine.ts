export type OriginStatus = 'confirmed'|'ambiguous'|'unknown';
export type Notoriety = 'recognized'|'little-known'|'underground'|'intermediate'|'unknown';
export type Artist = {id:string;name:string;type:string;countries:string[];originStatus:OriginStatus;originEvidence:string;originSources:string[];listenerCount:number|null;listenCount:number|null;notoriety:Notoriety;popularitySource:string|null;popularityObservedAt?:string;notorietyReview?:{decision:string;source:string;note:string};notorietyEvidence?:{method:string;country:string;cohortSize:number;percentile:number;listeners:number};source:string};
export type Track = {position:number;title:string;durationMs?:number;disc?:number;number?:string;artistCredit?:string};
export type TrackEdition = {dataset?:{source:string;mode:'prefix'|'full'|'blocks';sha256:string;indexSha256?:string;firstBlock?:number;endBlock?:number};provider?:'wikidata';wikidataId?:string;releaseId:string;title:string;date:string;country?:string};
export type Album = {id:string;title:string;year:number|null;artistIds:string[];artistCredit:string;creditsComplete:boolean;genres:string[];genreEvidence:string[];languages:string[];languageCoverage:'complete'|'partial'|'unknown';instrumental:'confirmed'|'not-instrumental'|'mixed'|'unknown';languageEvidence:string[];instrumentalEvidence:string[];source:string;dateSource:string;links:{platform:string;kind:string;url:string;label:string}[];tracks:Track[];trackSource?:string;trackEdition?:TrackEdition;cover:string|null;acquisition?:{primaryType:'Album';secondaryTypes:string[];officialReleaseId:string;officialReleaseSource:string;verifiedAt:string};enrichment?:{albumTypeStatus:string;languageCandidates:{code:string;source:string;scope:string;track?:string}[];noLyricsCandidates:string[];trackReferences:string[];notes:string[]}};
export type Catalog = {schemaVersion:number;date:string;kind:string;licenseNote:string;artists:Artist[];albums:Album[]};
// Index records intentionally omit evidence, external links and tracks.
export type ArtistSummary=Pick<Artist,'id'|'name'|'type'|'countries'|'originStatus'|'listenerCount'|'notoriety'>;
export type AlbumSummary=Pick<Album,'id'|'title'|'year'|'artistIds'|'artistCredit'|'creditsComplete'|'genres'|'languages'|'instrumental'>&{hasTracklist?:boolean;hasExactAlbumLink?:boolean};
export type CatalogIndex<A extends AlbumSummary=AlbumSummary,R extends ArtistSummary=ArtistSummary>=Omit<Catalog,'albums'|'artists'>&{albums:A[];artists:R[]};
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
export function countriesOf(album:AlbumSummary,artists:Map<string,ArtistSummary>):string[]|null {
  if(!album.creditsComplete||!album.artistIds.length)return null;
  const credited=album.artistIds.map(id=>artists.get(id));
  if(credited.some(a=>!a||a.originStatus!=='confirmed'||!a.countries.length))return null;
  return [...new Set(credited.flatMap(a=>a!.countries))];
}
export function matches(album:AlbumSummary, artists:Map<string,ArtistSummary>, f:Filters):boolean {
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
const collator=new Intl.Collator('es',{sensitivity:'base'});
const stable=(a:string,b:string)=>collator.compare(a,b)||a.localeCompare(b);
function randomOrder<T extends {id:string}>(items:T[],seed:string):T[]{return items.map(item=>({item,key:hash(seed+':'+item.id)})).sort((a,b)=>a.key-b.key||stable(a.item.id,b.item.id)).map(v=>v.item);}
export function diverseOrder<A extends AlbumSummary>(albums:A[],artists:Map<string,ArtistSummary>,seed:string):A[]{
  const byArtist=new Map<string,A[]>();
  for(const a of randomOrder(albums,seed)){const key=a.artistIds[0]??a.id;const list=byArtist.get(key)??[];list.push(a);byArtist.set(key,list);}
  const byCountry=new Map<string,string[]>();
  for(const artistId of byArtist.keys()){const a=artists.get(artistId);const key=a?.originStatus==='confirmed'?a.countries[0]??'?':'?';const list=byCountry.get(key)??[];list.push(artistId);byCountry.set(key,list);}
  const countryOrder=[...byCountry.keys()].sort((a,b)=>hash(seed+a)-hash(seed+b)||stable(a,b));
  const result:A[]=[];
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
function minListeners(album:AlbumSummary,artists:Map<string,ArtistSummary>):number{
  if(!album.creditsComplete||!album.artistIds.length)return Number.POSITIVE_INFINITY;
  const vals=album.artistIds.map(id=>artists.get(id)?.listenerCount);
  return vals.some(x=>x==null||x<=0)?Number.POSITIVE_INFINITY:Math.max(...vals as number[]);
}
type Entry={countries:string[]|null;decade:number|null;genres:string[];notoriety:Notoriety[]|null;listeners:number};
const indexCache=new WeakMap<CatalogIndex,DiscoveryIndex<AlbumSummary,ArtistSummary>>();
export type DiscoveryIndex<A extends AlbumSummary,R extends ArtistSummary>={artists:Map<string,R>;albums:Map<string,A>;byArtist:Map<string,A[]>;entries:Map<string,Entry>;countryCounts:Map<string,number>;genreCounts:Map<string,number>};
export function discoveryIndex<A extends AlbumSummary,R extends ArtistSummary>(catalog:CatalogIndex<A,R>):DiscoveryIndex<A,R>{
 const hit=indexCache.get(catalog);if(hit)return hit as DiscoveryIndex<A,R>;
 const artists=new Map(catalog.artists.map(a=>[a.id,a])),albums=new Map(catalog.albums.map(a=>[a.id,a]));
 const byArtist=new Map<string,A[]>(),entries=new Map<string,Entry>(),countryCounts=new Map<string,number>(),genreCounts=new Map<string,number>();
 for(const a of catalog.albums){
  const countries=countriesOf(a,artists),genres=genreKeys(a.genres);
  const all=a.artistIds.map(id=>artists.get(id)?.notoriety);
  const notoriety=a.creditsComplete&&all.length&&all.every(n=>n&&n!=='unknown')?[...new Set(all as Notoriety[])]:null;
  entries.set(a.id,{countries,decade:decade(a.year),genres,notoriety,listeners:minListeners(a,artists)});
  if(countries?.length===1)countryCounts.set(countries[0],(countryCounts.get(countries[0])??0)+1);
  for(const g of genres)genreCounts.set(g,(genreCounts.get(g)??0)+1);
  for(const id of a.artistIds){const list=byArtist.get(id)??[];list.push(a);byArtist.set(id,list);}
 }
 const result={artists,albums,byArtist,entries,countryCounts,genreCounts};indexCache.set(catalog,result);return result;
}
export function eligibleAlbums<A extends AlbumSummary,R extends ArtistSummary>(catalog:CatalogIndex<A,R>,f:Filters):A[]{
 const {entries}=discoveryIndex(catalog);
 const countries=new Set(f.countries),decades=new Set(f.decades),genres=new Set(f.genres?.map(normalize)),languages=new Set(f.languages),notoriety=new Set(f.notoriety);
 if(!countries.size&&!decades.size&&!genres.size&&!languages.size&&!notoriety.size)return catalog.albums;
 return catalog.albums.filter(a=>{
  const e=entries.get(a.id)!;
  if(countries.size&&(!e.countries||!e.countries.every(c=>countries.has(c))))return false;
  if(decades.size&&(e.decade===null||!decades.has(e.decade)))return false;
  if(genres.size&&!e.genres.some(g=>genres.has(g)))return false;
  if(languages.size&&!(a.instrumental==='confirmed'&&languages.has('instrumental'))&&!a.languages.some(l=>l!=='instrumental'&&languages.has(l)))return false;
  if(notoriety.size&&(!e.notoriety||!e.notoriety.every(n=>notoriety.has(n))))return false;
  return true;
 });
}
export type ArtistResult<R extends ArtistSummary=ArtistSummary>={artist:R;matchingAlbums:number;firstMatchedYear:number|null};
export type OrderedResults<A extends AlbumSummary=AlbumSummary,R extends ArtistSummary=ArtistSummary>={mode:'albums';items:A[]}|{mode:'artists';items:ArtistResult<R>[]};
export type Result<A extends AlbumSummary=AlbumSummary,R extends ArtistSummary=ArtistSummary>=OrderedResults<A,R>&{total:number;offset:number;limit:number};
export function orderResults<A extends AlbumSummary,R extends ArtistSummary>(catalog:CatalogIndex<A,R>,f:Filters={},preselected?:A[]):OrderedResults<A,R>{
 const {artists,entries}=discoveryIndex(catalog);
 const pool=preselected??eligibleAlbums(catalog,f);const sort=f.sort??'discover',seed=f.seed??'cartofonia';
 const sorted=sort==='discover'?diverseOrder(pool,artists,seed):sort==='random'?randomOrder(pool,seed):[...pool].sort((a,b)=>{
  const diff=sort==='year'?(a.year??Infinity)-(b.year??Infinity):sort==='alpha'?stable(a.title,b.title):(entries.get(a.id)?.listeners??Infinity)-(entries.get(b.id)?.listeners??Infinity);
  return diff||stable(a.id,b.id);
 });
 if(f.mode==='artists'){
  const seen=new Map<string,ArtistResult<R>>();
  for(const a of sorted)for(const id of a.artistIds){const artist=artists.get(id);if(!artist)continue;const prev=seen.get(id);if(prev){prev.matchingAlbums++;if(a.year!==null)prev.firstMatchedYear=Math.min(prev.firstMatchedYear??Infinity,a.year);}else seen.set(id,{artist,matchingAlbums:1,firstMatchedYear:a.year});}
  let items=[...seen.values()];
  if(sort==='alpha')items.sort((a,b)=>stable(a.artist.name,b.artist.name)||stable(a.artist.id,b.artist.id));
  if(sort==='year')items.sort((a,b)=>(a.firstMatchedYear??Infinity)-(b.firstMatchedYear??Infinity)||stable(a.artist.id,b.artist.id));
  if(sort==='least-known')items.sort((a,b)=>((a.artist.listenerCount??0)>0?a.artist.listenerCount!:Infinity)-((b.artist.listenerCount??0)>0?b.artist.listenerCount!:Infinity)||stable(a.artist.id,b.artist.id));
  if(sort==='random')items=randomOrder(items.map(v=>({...v,id:v.artist.id})),seed);
  return {mode:'artists',items};
 }
 return {mode:'albums',items:sorted};
}
export function pageResults<A extends AlbumSummary,R extends ArtistSummary>(r:OrderedResults<A,R>,offset=0,limit=24):Result<A,R>{
 offset=Math.max(0,offset);limit=Math.min(100,Math.max(1,limit));
 return r.mode==='albums'?{mode:'albums',total:r.items.length,offset,limit,items:r.items.slice(offset,offset+limit)}:{mode:'artists',total:r.items.length,offset,limit,items:r.items.slice(offset,offset+limit)};
}
export function discover<A extends AlbumSummary,R extends ArtistSummary>(catalog:CatalogIndex<A,R>,f:Filters={},preselected?:A[]):Result<A,R>{
 // A single random album is the first element of the same seeded ordering,
 // without sorting the entire catalog or requiring any detailed data.
 if(f.mode!=='artists'&&f.sort==='random'&&(f.offset??0)===0&&f.limit===1){
  const pool=preselected??eligibleAlbums(catalog,f),seed=f.seed??'cartofonia';let best:A|undefined,key=Infinity;
  for(const a of pool){const h=hash(seed+':'+a.id);if(h<key||(h===key&&best&&stable(a.id,best.id)<0)){best=a;key=h;}}
  return {mode:'albums',total:pool.length,offset:0,limit:1,items:best?[best]:[]};
 }
 return pageResults(orderResults(catalog,f,preselected),f.offset,f.limit);
}
export function showcase(catalog:CatalogIndex,seed:string){
 const {countryCounts,genreCounts}=discoveryIndex(catalog);
 const countries=[...new Set(catalog.artists.flatMap(a=>a.countries))].filter(c=>(countryCounts.get(c)??0)>=2);
 const decades=[...new Set(catalog.albums.map(a=>decade(a.year)).filter((d):d is number=>d!==null))];
 const c=countries.sort((a,b)=>hash(seed+a)-hash(seed+b))[0],d=decades.sort((a,b)=>hash(seed+a)-hash(seed+b))[0];
 const genre=[...new Set(catalog.albums.flatMap(a=>a.genres))].filter(g=>(genreCounts.get(normalize(g))??0)>=2).sort((a,b)=>hash(seed+a)-hash(seed+b))[0];
 const modules=[
  {id:'hidden',label:'Joyas ocultas',filters:{notoriety:['underground','little-known'] as Notoriety[]}},
  {id:'country',label:'País inesperado',filters:c?{countries:[c]}:null},
  {id:'culture',label:'Exploración cultural',filters:genre?{genres:[genre]}:null},
  {id:'time',label:'Viaje temporal',filters:d!==undefined?{decades:[d]}:null},
 ];
 return modules.map(m=>{const total=m.filters?eligibleAlbums(catalog,m.filters).length:0;return {...m,available:total>0,total};});
}
export function coverage(c:CatalogIndex){
 const {entries}=discoveryIndex(c),n=c.albums.length;
 const count=(fn:(a:AlbumSummary)=>boolean)=>c.albums.filter(fn).length;
 return {albums:n,artists:c.artists.length,confirmedOrigins:c.artists.filter(a=>a.originStatus==='confirmed').length,countries:[...new Set([...entries.values()].flatMap(e=>e.countries??[]))].sort(),albumCountry:count(v=>!!entries.get(v.id)?.countries),year:count(v=>v.year!==null),genres:count(v=>v.genres.length>0),language:count(v=>v.languages.length>0),instrumentalKnown:count(v=>v.instrumental!=='unknown'),instrumentalConfirmed:count(v=>v.instrumental==='confirmed'),popularityMeasured:c.artists.filter(v=>v.listenerCount!==null).length,notorietyClassified:c.artists.filter(v=>v.notoriety!=='unknown').length,exactAlbumLinks:count(v=>v.hasExactAlbumLink??('links' in v&&(v as Album).links.some(l=>l.kind==='exact-album'))),tracklists:count(v=>v.hasTracklist??('tracks' in v&&(v as Album).tracks.length>0))};
}
