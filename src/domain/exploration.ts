import {memoryDetails,type Dataset,type IndexedDataset,type Details,type Geography} from '../data/catalog';
import {decade,eligibleAlbums,genreKeys,coverage,discoveryIndex,type Filters,type Notoriety,type CatalogIndex,type ArtistSummary,type AlbumSummary} from './engine';
export const dimensions=['countries','decades','genres','languages','notoriety'] as const;
export type Dimension=typeof dimensions[number];
export type Selection=Record<Dimension,string[]>;
export type Mode=NonNullable<Filters['mode']>;
export type Sort=NonNullable<Filters['sort']>;
export const sorts=['discover','year','alpha','least-known','random'] as const;
export const PAGE_SIZE=18;
export const labels:Record<Dimension,string>={countries:'País de origen',decades:'Década',genres:'Género',languages:'Idioma / instrumental',notoriety:'Notoriedad (experimental)'};
export const notes:Record<Dimension,string>={countries:'Origen de todos los artistas acreditados, no lugar de publicación. Los países sin catálogo se pueden seleccionar.',decades:'Año del grupo de lanzamiento original, no de la reedición.',genres:'Etiquetas documentadas del álbum. Puedes seleccionar varios géneros.',languages:'Solo idiomas cantados documentados. Instrumental exige evidencia independiente. Cobertura del catálogo limitada.',notoriety:'Proxy experimental de presencia en ListenBrainz, con revisión de baja presencia. No mide fama ni calidad.'};
export const langNames:Record<string,string>={spa:'Español',por:'Portugués',eng:'Inglés',jpn:'Japonés',tmh:'Tamashek (tuareg)',instrumental:'Exclusivamente instrumental'};
export const notorietyNames:Record<Notoriety,string>={recognized:'Alta presencia digital',intermediate:'Presencia intermedia','little-known':'Baja presencia revisada',underground:'Muy baja presencia revisada',unknown:'Sin clasificación fiable'};
export const formatGenre=(g:string)=>g.charAt(0).toUpperCase()+g.slice(1);
export const newSeed=():string=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+Math.random().toString(36);
export const blankSelection=():Selection=>({countries:[],decades:[],genres:[],languages:[],notoriety:[]});
export type Model={catalog:CatalogIndex;map:Geography;covers:Record<string,string>;details:Details;discography:Map<string,AlbumSummary[]>;artists:Map<string,ArtistSummary>;albums:Map<string,AlbumSummary>;names:Map<string,string>;countryCounts:Map<string,number>;options:Selection;stats:ReturnType<typeof coverage>};
export function makeModel(data:Dataset|IndexedDataset):Model{
 const names=new Map(data.map.countries.map(c=>[c.code,c.name]));
 const region=new Intl.DisplayNames(['es'],{type:'region'});
 for(const code of data.map.extraCountryCodes??[])if(!names.has(code)) names.set(code,region.of(code)??code);
 const index=discoveryIndex(data.catalog as CatalogIndex);
 const countryCounts=new Map([...names.keys()].map(code=>[code,index.countryCounts.get(code)??0]));
 const collator=new Intl.Collator('es');
 const options:Selection={
  countries:[...names.keys()].sort((a,b)=>collator.compare(names.get(a)??a,names.get(b)??b)),
  decades:[...new Set(data.catalog.albums.map(a=>decade(a.year)).filter(v=>v!==null))].sort((a,b)=>a-b).map(String),
  genres:[...new Set(data.catalog.albums.flatMap(a=>genreKeys(a.genres)))].sort(collator.compare),
  languages:[...new Set(data.catalog.albums.flatMap(a=>a.languages)),'instrumental'].sort((a,b)=>collator.compare(langNames[a]??a,langNames[b]??b)),
  notoriety:['little-known','underground','intermediate','recognized']
 };
 return {...data,names,countryCounts,options,artists:index.artists,albums:index.albums,discography:index.byArtist,details:'details' in data?data.details:memoryDetails(data.catalog),stats:coverage(data.catalog)};
}
export const countryName=(m:Model,v:string)=>m.names.get(v)??v;
export function pretty(m:Model,k:Dimension,v:string){
 if(k==='countries')return countryName(m,v);
 if(k==='decades')return v+'–'+(Number(v)+9);
 if(k==='genres')return formatGenre(v);
 if(k==='languages')return langNames[v]??v;
 return notorietyNames[v as Notoriety]??v;
}
export function selectionFromFilters(f:Filters):Selection{
 const s=blankSelection();for(const key of dimensions)s[key]=(f[key]??[]).map(String);return s;
}
export type ExploreState={selection:Selection;mode:Mode;sort:Sort;offset:number;seed:string};
export const initialState=(selection=blankSelection(),mode:Mode='albums',sort:Sort='discover',seed=newSeed()):ExploreState=>({selection,mode,sort,offset:0,seed});
export function toFilters(s:ExploreState):Filters{
 const {countries,decades,genres,languages,notoriety}=s.selection;
 return {countries,decades:decades.map(Number),genres,languages,notoriety:notoriety as Notoriety[],mode:s.mode,sort:s.sort,offset:s.offset,limit:PAGE_SIZE,seed:s.seed};
}
// Count each option on the pool matching the other dimensions. The preview
// below uses the full selected combination (including multinational credits).
export function facetCounts(model:Model,selection:Selection,dimension:Dimension):Map<string,number>{
 const counts=new Map<string,number>(),base={...selection,[dimension]:[]};
 const available=eligibleAlbums(model.catalog,toFilters(initialState(base,'albums','discover','facets')));
 const {entries}=discoveryIndex(model.catalog);
 for(const a of available){
  const e=entries.get(a.id)!;
  const keys=dimension==='countries'?(e.countries?.length===1?e.countries:[]):dimension==='decades'?(e.decade===null?[]:[String(e.decade)]):dimension==='genres'?e.genres:dimension==='languages'?[...a.languages.filter(v=>v!=='instrumental'),...(a.instrumental==='confirmed'?['instrumental']:[])]:e.notoriety?.length===1?e.notoriety:[];
  for(const k of new Set(keys))counts.set(k,(counts.get(k)??0)+1);
 }
 return counts;
}
export type ExploreAction={type:'set';key:Dimension;values:string[]}|{type:'toggle';key:Dimension;value:string}|{type:'replace';selection:Selection}|{type:'clear'}|{type:'mode';mode:Mode}|{type:'sort';sort:Sort}|{type:'page';offset:number}|{type:'restore';state:ExploreState};
export function reducer(s:ExploreState,a:ExploreAction):ExploreState{
 switch(a.type){
 case 'set':return {...s,offset:0,selection:{...s.selection,[a.key]:[...new Set(a.values)]}};
 case 'toggle':{const v=s.selection[a.key];return reducer(s,{type:'set',key:a.key,values:v.includes(a.value)?v.filter(x=>x!==a.value):[...v,a.value]});}
 case 'replace':return {...s,selection:a.selection,offset:0};
 case 'clear':return {...s,selection:blankSelection(),offset:0};
 case 'mode':return {...s,mode:a.mode,offset:0};
 case 'sort':return {...s,sort:a.sort,offset:0};
 case 'page':return {...s,offset:Math.max(0,a.offset)};
 case 'restore':return a.state;
 }
}
const queryKey:Record<Dimension,string>={countries:'pais',decades:'decada',genres:'genero',languages:'idioma',notoriety:'presencia'};
export function parseQuery(search:string,m:Model,seed=newSeed()):ExploreState{
 const q=new URLSearchParams(search),s=blankSelection();
 for(const k of dimensions)s[k]=[...new Set(q.getAll(queryKey[k]))].filter(v=>m.options[k].includes(v));
 const mode=q.get('modo')==='artists'?'artists':'albums', raw=q.get('orden');
 const sort=sorts.includes(raw as Sort)?raw as Sort:'discover';
 return initialState(s,mode,sort,seed);
}
export function serializeQuery(s:ExploreState):string{
 const q=new URLSearchParams();for(const k of dimensions)for(const v of s.selection[k])q.append(queryKey[k],v);
 if(s.mode!=='albums')q.set('modo',s.mode);if(s.sort!=='discover')q.set('orden',s.sort);
 return q.size?'?'+q.toString():'';
}
export function resultLabel(total:number,mode:Mode){return total+' '+(mode==='albums'?(total===1?'álbum':'álbumes'):(total===1?'artista':'artistas'))}
export function eligibleArtistAlbums(c:CatalogIndex,s:ExploreState,id:string){return eligibleAlbums(c,toFilters(s)).filter(a=>a.artistIds.includes(id));}
export function safeUrl(url:string):string|null {try{const u=new URL(url);return u.protocol==='https:'?u.href:null;}catch{return null;}}


// Keep album/artist links separate from the filter query. No search by name.
export type LinkedDetail={type:'album'|'artist';id:string};
const entityId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function parseDetailQuery(search:string):LinkedDetail|undefined{
 const q=new URLSearchParams(search),album=q.get('album'),artist=q.get('artista');
 if(album&&entityId.test(album)&&!artist)return {type:'album',id:album};
 if(artist&&entityId.test(artist)&&!album)return {type:'artist',id:artist};
 return undefined;
}
export function detailQuery(search:string,view?:LinkedDetail):string{
 const q=new URLSearchParams(search);q.delete('album');q.delete('artista');
 if(view&&entityId.test(view.id))q.set(view.type==='album'?'album':'artista',view.id);
 return q.size?'?'+q.toString():'';
}
export function pickUnseen<T>(items:T[],getId:(item:T)=>string,seen:Set<string>,choose:(length:number)=>number):T|undefined{
 if(!items.length)return;
 let available=items.filter(item=>!seen.has(getId(item)));
 // Once every eligible record was shown, reset only this pool.
 if(!available.length){for(const item of items)seen.delete(getId(item));available=items;}
 const picked=available[choose(available.length)];
 if(picked!==undefined)seen.add(getId(picked));
 return picked;
}
export function randomIndex(length:number):number{
 // Rejection sampling keeps the random choice uniform, including long lists.
 if(length<=1)return 0;
 if(!globalThis.crypto?.getRandomValues)return Math.floor(Math.random()*length);
 const buffer=new Uint32Array(1),limit=2**32-(2**32%length);
 do{globalThis.crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
 return buffer[0]%length;
}
