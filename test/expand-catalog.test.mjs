import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialQueue,prepareStore,coverage,assertNoRegression,validateQueue} from '../scripts/catalog-store.mjs';
import {MusicBrainzClient} from '../scripts/refresh-catalog.mjs';
import {applyEditorialSeeds,ensureExpansion,acceptCandidates,countryQuery,verifiedArtist,normalizeGroup,expandCatalog} from '../scripts/expand-catalog.mjs';
const base=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url)));
const covers=JSON.parse(await readFile(new URL('../public/data/covers.json',import.meta.url)));
const seeds=JSON.parse(await readFile(new URL('../data/expansion-seeds.json',import.meta.url)));
const id='11111111-1111-4111-8111-111111111111',gid='22222222-2222-4222-8222-222222222222',rid='33333333-3333-4333-8333-333333333333';
const now0=Date.parse('2026-12-22T07:00:00Z');
const fresh=()=>({catalog:structuredClone(base),covers:structuredClone(covers),queue:initialQueue(base),provenance:{kind:'fixture'}});
const res=(status,json,h=null)=>({status,ok:status>=200&&status<300,headers:{get:()=>h},json:async()=>json});
const candidate=(country='Q189',mbid=id,kind='group')=>({item:{value:'http://www.wikidata.org/entity/'+country},mbid:{value:mbid},kind:{value:kind}});
const artist={id,name:'Fixture artist (not published)',type:'Group',country:'IS',relations:[{type:'wikidata',url:{resource:'https://www.wikidata.org/wiki/Q189'}}]};
const credit=[{name:artist.name,artist:{id,name:artist.name},joinphrase:''}];
const group={id:gid,title:'Fixture album (not published)','primary-type':'Album','secondary-types':[],'first-release-date':'1990-02','artist-credit':credit};
const official={id:rid,title:group.title,status:'Official','release-group':{id:gid},'artist-credit':credit,date:'1990','cover-art-archive':{front:true},media:[{position:1,'track-count':1,tracks:[{position:1,title:'Fixture song'}]}]};
function harness({mbHandler=()=>res(500,{}),wdHandler=()=>res(200,{results:{bindings:[candidate()]}}),lbHandler=()=>res(200,[{artist_mbid:id,total_listen_count:15,total_user_count:4}])}={}){
 let t=now0;const now=()=>t,sleep=async ms=>{t+=ms;},paths=[];
 const mk=(providerName,fetcher)=>new MusicBrainzClient({providerName,fetcher:async(url,opts)=>{paths.push([providerName,url,opts.method??'GET']);return fetcher(url,opts);},now,sleep,random:()=>0});
 return {now,client:mk('MusicBrainz',mbHandler),wd:mk('Wikidata',wdHandler),lb:mk('ListenBrainz',lbHandler),paths,countries:{IS:'Q189'},seeds:{records:[]},maxJobs:12};
}
test('semillas verificadas solo agregan registros y portadas nuevas, sin repetir ni destruir',()=>{
 const d=fresh(),before=structuredClone(d),initial=coverage(d.catalog);
 // Deployment fixtures may already include the real seeds.
 const expected=seeds.records.filter(r=>!d.catalog.albums.some(a=>a.id===r.albumId)).length;
 assert.equal(applyEditorialSeeds(d,seeds),expected);assert.equal(applyEditorialSeeds(d,seeds),0);
 assertNoRegression(before,d);assert.equal(coverage(d.catalog).albums,initial.albums+expected);
 for(const r of seeds.records){const a=d.catalog.artists.find(a=>a.id===r.artistId);assert.deepEqual(a.countries,[r.country]);const g=d.catalog.albums.find(a=>a.id===r.albumId);assert.ok(g.acquisition.officialReleaseSource.endsWith(r.releaseId));}
});
test('consulta explícita de país, nacimiento y ciudadanía sin conflictos',()=>{
 const q=countryQuery('Q189',24);assert.match(q,/P27 wd:Q189/);assert.match(q,/P19/);assert.match(q,/P495 wd:Q189/);assert.match(q,/FILTER NOT EXISTS/);assert.match(q,/LIMIT 24 OFFSET 24/);
 assert.throws(()=>countryQuery('Q189 } malicious',0),/Cursor/);
});
test('candidatos ambiguos no se publican, MBID y tipo deben coincidir',()=>{
 const d=fresh(),e=ensureExpansion(d,{IS:'Q189'});assert.equal(acceptCandidates(e,d.catalog,[candidate()],'IS'),1);
 const j=e.artists[id];assert.ok(verifiedArtist(artist,j));
 assert.equal(verifiedArtist({...artist,country:'CL'},j),null);assert.equal(verifiedArtist({...artist,type:'Person'},j),null);assert.equal(verifiedArtist({...artist,id:gid},j),null);
 assert.equal(verifiedArtist({...artist,relations:[{type:'wikidata',url:{resource:'https://www.wikidata.org/wiki/Q1'}}]},j),null);
 acceptCandidates(e,d.catalog,[candidate('Q298')],'CL');assert.equal(j.stage,'review');assert.equal(d.catalog.artists.some(a=>a.id===id),false);
});
test('album requiere crédito íntegro y tipo primario Album, no EP o colaboración sin verificar',()=>{
 assert.ok(normalizeGroup(group,id));assert.equal(normalizeGroup({...group,'primary-type':'EP'},id),null);
 assert.equal(normalizeGroup({...group,'artist-credit':[...credit,{artist:{id:rid}}]},id),null);
 assert.equal(normalizeGroup({...group,'artist-credit':[]},id),null);
 assert.equal(normalizeGroup({...group,'secondary-types':undefined},id),null);
});
test('flujo automático completo: país, métrica, identidad, grupo, edición oficial y pistas',async()=>{
 const d=fresh(),before=structuredClone(d),h=harness({mbHandler:url=>url.includes('/artist/')?res(200,artist):url.includes('release-group?')?res(200,{'release-groups':[group],'release-group-count':1}):res(200,{releases:[official]})});
 const result=await expandCatalog(d,h);
 assert.equal(result.candidatesAdded,1);assert.equal(result.albumsAdded,1);assert.equal(result.artistsAdded,1);
 const a=d.catalog.artists.find(a=>a.id===id);assert.equal(a.listenerCount,4);assert.equal(a.notoriety,'unknown');
 const g=d.catalog.albums.find(a=>a.id===gid);assert.equal(g.tracks.length,1);assert.equal(g.trackEdition.releaseId,rid);assert.deepEqual(g.languages,[]);assert.equal(g.instrumental,'unknown');
 assert.equal(d.queue.jobs[gid].status,'done');
 assert.ok(d.covers[gid].includes(rid));assertNoRegression(before,d);
 const snapshot=prepareStore(d).manifest.snapshotId;
 await expandCatalog(d,h);assert.equal(d.catalog.albums.filter(a=>a.id===gid).length,1);assert.equal(prepareStore(d).manifest.snapshotId,snapshot);
});
test('edición bootleg o de otro grupo queda en revisión, nunca publica artista huérfano',async()=>{
 const d=fresh(),h=harness({mbHandler:url=>url.includes('/artist/')?res(200,artist):url.includes('release-group?')?res(200,{'release-groups':[group],'release-group-count':1}):res(200,{releases:[{...official,status:'Bootleg'},{...official,'release-group':{id:rid}}]})});
 await expandCatalog(d,h);assert.equal(d.queue.expansion.groups[gid].status,'review');assert.ok(!d.catalog.albums.some(a=>a.id===gid));assert.ok(!d.catalog.artists.some(a=>a.id===id));
});
test('fuente MusicBrainz pausada no recibe peticiones; candidatos independientes quedan persistidos',async()=>{
 const d=fresh();d.queue.provider={blocked:false,nextEligibleAt:'2026-12-23T00:00:00Z',reason:'Pausa previa'};const h=harness();
 const old=prepareStore(d).manifest.snapshotId;await expandCatalog(d,h);
 assert.equal(h.client.requests,0);assert.equal(d.queue.expansion.artists[id].stage,'identity');assert.equal(prepareStore(d).manifest.snapshotId,old);
 validateQueue(d.queue,d.catalog);
});
test('Wikidata 403 se detiene y no vuelve a consultar automáticamente',async()=>{
 const d=fresh(),h=harness({wdHandler:()=>res(403,{})});d.queue.provider={blocked:true,nextEligibleAt:null,reason:'bloqueado'};
 await expandCatalog(d,h);assert.equal(d.queue.expansion.providers.wikidata.blocked,true);
 await expandCatalog(d,h);assert.equal(h.wd.requests,1);assert.equal(h.client.requests,0);
});
test('MusicBrainz conserva cursor y candidatos ante error; ningún dato confirmado se pierde',async()=>{
 const d=fresh(),before=structuredClone(d),h=harness({mbHandler:()=>res(503,{},'3600')});
 await expandCatalog(d,h);assert.equal(d.queue.expansion.artists[id].stage,'identity');assert.ok(d.queue.expansion.artists[id].nextAttemptAt);assert.ok(d.queue.provider.nextEligibleAt);
 assertNoRegression(before,d);assert.ok(!d.catalog.artists.some(a=>a.id===id));
});
test('CLI completa la expansión offline y guarda el snapshot aun con proveedores pausados',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {spawnSync}=await import('node:child_process');
 const {writeStore,readStore,writeJson,makeFloor}=await import('../scripts/catalog-store.mjs');
 const dir=await mkdtemp(join(tmpdir(),'cartofonia-cli-'));
 try{
  const d=fresh(),root=join(dir,'store'),floor=join(dir,'floor.json');
  const paused={blocked:true,nextEligibleAt:null,reason:'Fixture sin acceso de red'};
  d.queue.provider={...paused};
  const exp=ensureExpansion(d,{IS:'Q189'});exp.providers.wikidata={...paused};exp.providers.listenbrainz={...paused};
  await writeStore(root,d);await writeJson(floor,makeFloor(d.catalog,d.covers,{}));
  const result=spawnSync(process.execPath,['scripts/refresh-catalog.mjs',root,floor],{encoding:'utf8',timeout:15000,env:{...process.env,CATALOG_MAX_JOBS:'12',RESUME_PROVIDER:'false',GITHUB_OUTPUT:'',GITHUB_STEP_SUMMARY:''}});
  assert.equal(result.status,0,result.stderr);
  const report=JSON.parse(result.stdout);assert.equal(report.requests,0);assert.equal(report.expansion.requests.wikidata,0);
  const final=await readStore(root);assertNoRegression(d,final);assert.equal(final.catalog.albums.length,d.catalog.albums.length+report.expansion.editorialAdded);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('adquisición alterna pistas pendientes y candidatos verificados, y publica un álbum antes de validar todas las identidades',async()=>{
 const {acquire}=await import('../scripts/refresh-catalog.mjs');
 const d=fresh(),target=d.catalog.albums.find(a=>d.covers[a.id]&&!a.acquisition);
 target.tracks=[];delete target.trackSource;delete target.trackEdition;
 d.queue=initialQueue(d.catalog);
 for(const j of Object.values(d.queue.jobs))if(j.entityId!==target.id&&j.status==='pending'){j.status='retry';j.nextAttemptAt='2027-01-01T00:00:00Z';}
 const e=ensureExpansion(d,{IS:'Q189'});
 acceptCandidates(e,d.catalog,[candidate()],'IS');
 const extraId='44444444-4444-4444-8444-444444444444';
 acceptCandidates(e,d.catalog,[candidate('Q190',extraId)],'IS');
 e.artists[id].artist=verifiedArtist(artist,e.artists[id]);e.artists[id].stage='discography';
 e.providers.wikidata.blocked=true;e.providers.listenbrainz.blocked=true;
 const verifiedTrack={...official,id:d.covers[target.id].split('/')[4],title:target.title,'release-group':{id:target.id},'artist-credit':[]};
 const h=harness({mbHandler:url=>url.includes('/release/')?res(200,verifiedTrack):url.includes('release-group?artist='+id)?res(200,{'release-groups':[group],'release-group-count':1}):url.includes('release-group='+gid)?res(200,{releases:[official]}):res(404,{})});
 const before=structuredClone(d);
 const r=await acquire(d,{...h,maxJobs:6});
 const paths=h.paths.filter(x=>x[0]==='MusicBrainz').map(x=>x[1]);
 assert.match(paths[0],/\/release\//);assert.match(paths[1],new RegExp('release-group\\?artist='+id));assert.match(paths[2],new RegExp('release-group='+gid));
 assert.equal(r.added,1);assert.equal(r.expansion.albumsAdded,1);assert.ok(d.catalog.albums.some(a=>a.id===gid));assertNoRegression(before,d);validateQueue(d.queue,d.catalog);
});
test('ediciones oficiales paginadas esperan la página siguiente antes de enviar a revisión',async()=>{
 const d=fresh();
 let browse=0;const h=harness({mbHandler:url=>url.includes('/artist/')?res(200,artist):url.includes('release-group?')?res(200,{'release-groups':[group],'release-group-count':1}):++browse===1?res(200,{'release-count':2,releases:[{...official,status:'Bootleg'}]}):res(200,{'release-count':2,releases:[official]})});
 const r=await expandCatalog(d,h);
 assert.equal(r.albumsAdded,1);assert.equal(d.queue.expansion.groups[gid].status,'done');assert.ok(h.paths.some(x=>x[1].includes('limit=5&offset=1')));
});
