import {expect,it} from 'vitest';
import {gzipBytes,uuid} from './scale-helpers.mjs';
import {data} from './fixture';
import {encodeIndex,projectCatalog} from '../src/data/projection.mjs';
import {coverage,discover,eligibleAlbums,orderResults,pageResults,showcase,discoveryIndex,type Catalog,type Filters,type Notoriety} from '../src/domain/engine';
import * as legacy from './legacy-engine';
const countries=['CL','AR','BR','PE','CO','MX','US','CA','FR','DE','NO','SE','JP','KR','AU','NZ','GB','IE','ES','PT','IT','GR','PL','FI','DK','ZA','ML','SN','NG','GH','ET','EG','MA','TN','TR','IN','ID','MY','PH','TH','VN','CN','TW','IS','CZ','AT','CH','BE','NL','UY'];
function makeSynthetic():Catalog{
 const artists=Array.from({length:1000},(_,i)=>({...data.catalog.artists[i%data.catalog.artists.length],id:uuid('artist'+i),name:'Fixture artista '+i+' '+data.catalog.artists[i%data.catalog.artists.length].name,countries:i%23===0?[]:[countries[i%countries.length]],originStatus:i%23===0?'unknown' as const:i%19===0?'ambiguous' as const:'confirmed' as const,listenerCount:i%17===0?null:i*19,notoriety:(i%17===0?'unknown':['recognized','little-known','underground','intermediate'][i%4]) as Notoriety}));
 const albums=Array.from({length:10000},(_,i)=>{
  const t=data.catalog.albums[i%data.catalog.albums.length],a=artists[i%artists.length],id=uuid('album'+i);
  return {...t,id,title:'Fixture '+i+' '+t.title,artistCredit:a.name,artistIds:i%11===0?[a.id,artists[(i+1)%artists.length].id]:[a.id],creditsComplete:i%31!==0,year:i%27===0?null:1950+i%75,cover:'https://coverartarchive.org/release/'+uuid('cover'+i)+'/front-250',tracks:Array.from({length:11},(_,j)=>({position:j+1,title:'Fixture pista '+i+'-'+j,durationMs:180000+j*531})),trackSource:'https://musicbrainz.org/release/'+uuid('edition'+i)};
 });
 return {...data.catalog,artists,albums};
}
const cases:Filters[]=[{}, {countries:['CL']},{countries:['CL','BR']},{countries:['NO','SE'],decades:[1970,1980]},{genres:['Rock','jazz']},{languages:['instrumental']},{languages:['spa','eng','instrumental']},{notoriety:['little-known','underground']},{countries:['BR'],languages:['instrumental']},{countries:['CL','BR','AR'],decades:[1960,1970,1980,2000],genres:['rock','folk'],notoriety:['intermediate','recognized']},{countries:['AQ']}];
const modes=['albums','artists'] as const,sorts=['discover','year','alpha','least-known','random'] as const;
const summary=(r:ReturnType<typeof discover>|ReturnType<typeof legacy.discover>)=>({mode:r.mode,total:r.total,offset:r.offset,limit:r.limit,items:r.mode==='albums'?r.items.map(a=>a.id):r.items.map(a=>[a.artist.id,a.matchingAlbums,a.firstMatchedYear])});
it('conserva filtros, cobertura, vitrinas, orden y páginas de la versión anterior',()=>{
 const c=data.catalog,index=projectCatalog(c);
 expect(coverage(index)).toEqual(legacy.coverage(c));
 for(const f of cases){
  expect(eligibleAlbums(index,f).map(a=>a.id)).toEqual(legacy.eligibleAlbums(c,f).map(a=>a.id));
  for(const mode of modes)for(const sort of sorts){
   const q={...f,mode,sort,seed:'comparison',offset:18,limit:18};
   expect(summary(discover(index,q))).toEqual(summary(legacy.discover(c,q)));
  }
  const q={...f,sort:'random' as const,seed:'first',limit:1};
  expect(summary(discover(index,q))).toEqual(summary(legacy.discover(c,q)));
 }
 for(const seed of ['abc','seed-1','2026'])expect(showcase(index,seed)).toEqual(legacy.showcase(c,seed));
});
it('mantiene paridad y escala en 10.000 álbumes sintéticos (no publicados)',()=>{
 const full=makeSynthetic();const index=projectCatalog(full);
 const covers=Object.fromEntries(full.albums.map(a=>[a.id,a.cover]));
 const gz=gzipBytes(JSON.stringify(encodeIndex(index,covers as Record<string,string>,'a'.repeat(64))));
 const mapGz=gzipBytes(JSON.stringify(data.map));
 const start=performance.now();discoveryIndex(index);const coldMs=performance.now()-start;
 for(const f of cases){
  expect(eligibleAlbums(index,f).map(a=>a.id)).toEqual(legacy.eligibleAlbums(full,f).map(a=>a.id));
  for(const sort of sorts){
   const q={...f,mode:'albums' as const,sort,seed:'scale',offset:36,limit:18};
   expect(summary(discover(index,q))).toEqual(summary(legacy.discover(full,q)));
  }
 }
 const times:number[]=[];
 for(let i=0;i<120;i++){
  const f={...cases[i%cases.length],mode:modes[i%modes.length],sort:sorts[i%sorts.length],seed:'benchmark'+i};
  const t=performance.now();const pool=eligibleAlbums(index,f);const ordered=orderResults(index,f,pool);pageResults(ordered,0,18);times.push(performance.now()-t);
 }
 times.sort((a,b)=>a-b);const p95=times[Math.ceil(times.length*.95)-1];
 console.log(JSON.stringify({syntheticAlbums:index.albums.length,syntheticArtists:index.artists.length,indexGzip:gz,mapGzip:mapGz,initialDataGzip:gz+mapGz+1024,coldIndexMs:+coldMs.toFixed(2),filterOrderP95Ms:+p95.toFixed(2),maxMs:+times.at(-1)!.toFixed(2),samples:times.length}));
 expect(gz+mapGz+1024).toBeLessThan(1_000_000);
 expect(p95).toBeLessThan(200);
},30000);
