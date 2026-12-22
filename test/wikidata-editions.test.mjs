import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialQueue,prepareStore,assertNoRegression,validateCatalog} from '../scripts/catalog-store.mjs';
import {editionQuery,applyEditionRows,discoverEditions} from '../scripts/wikidata-editions.mjs';
import {ensureExpansion} from '../scripts/expand-catalog.mjs';
import {MusicBrainzClient,refresh,acquire} from '../scripts/refresh-catalog.mjs';
const catalog=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url)));
const covers=JSON.parse(await readFile(new URL('../public/data/covers.json',import.meta.url)));
const rid='33333333-3333-4333-8333-333333333333',now=()=>Date.parse('2026-12-22T07:00:00Z');
function fixture(official=true){
 const c=structuredClone(catalog),a=c.albums.find(a=>a.artistIds.length===1&&a.creditsComplete);
 a.tracks=[];delete a.trackEdition;delete a.trackSource;
 if(official)a.acquisition={primaryType:'Album',secondaryTypes:[],officialReleaseId:rid,officialReleaseSource:'https://musicbrainz.org/release/'+rid,verifiedAt:'2026-12-22'};else delete a.acquisition;
 const d={catalog:c,covers:structuredClone(covers),queue:initialQueue(c),provenance:{kind:'test'}};
 ensureExpansion(d,{});return {d,a,t:{id:a.id,artistId:a.artistIds[0],job:d.queue.jobs[a.id]}};
}
const entity=id=>'http://www.wikidata.org/entity/Q'+id;
const row=(t,pos,over={})=>Object.fromEntries(Object.entries({groupId:t.id,artistId:t.artistId,group:entity(1),edition:entity(2),releaseId:rid,count:'2',statement:'statement-'+pos,position:String(pos),track:entity(100+pos),title:'Fixture pista '+pos,...over}).map(([k,value])=>[k,{value}]));
test('consulta vincula grupo y artista exactos, edición, recuento y posiciones',()=>{
 const {t}=fixture();const q=editionQuery([t]);for(const property of ['P436','P175','P434','P629','P5813','P658','P2635','P1545','P1476'])assert.ok(q.includes(property));assert.throws(()=>editionQuery([{...t,id:'bad'}]));
});
test('lista completa de edición oficial ya comprobada se publica con fuente Wikidata, sin sustituir pistas',()=>{
 const {d,a,t}=fixture(),before=structuredClone(d);
 const r=applyEditionRows(d,[t],[row(t,2),row(t,1)],now());
 assert.equal(r.tracklists,1);assert.equal(a.tracks.length,2);assert.equal(a.trackSource,'https://www.wikidata.org/wiki/Q2');assert.equal(a.trackEdition.provider,'wikidata');assert.equal(a.tracks[0].disc,undefined);assert.equal(t.job.status,'done');
 assertNoRegression(before,d);assert.equal(applyEditionRows(d,[t],[row(t,2),row(t,1)],now()).tracklists,0);
});
test('recuento, posición, crédito o identidad contradictorios no se publican; solo pistas de búsqueda',()=>{
 for(const make of [t=>[row(t,1)],t=>[row(t,1),row(t,1,{statement:'another'})],t=>[row(t,1),row(t,2,{count:'3'})],t=>[row(t,1),row(t,2,{title:''})],t=>[row(t,1),row(t,2,{group:entity(55)})],t=>[row(t,1),row(t,2,{artistId:rid})],t=>[row(t,1,{edition:entity(1)}),row(t,2,{edition:entity(1)})]]){
  const {d,a,t}=fixture();assert.equal(applyEditionRows(d,[t],make(t),now()).tracklists,0);assert.equal(a.tracks.length,0);
 }
 const {d,a,t}=fixture(false);assert.equal(applyEditionRows(d,[t],[row(t,1),row(t,2)],now()).tracklists,0);assert.equal(t.job.editionHint.releaseId,rid);assert.equal(a.tracks.length,0);
});
test('edición no oficial no puede falsear una lista fuente Wikidata',()=>{
 const {d,a,t}=fixture();applyEditionRows(d,[t],[row(t,1),row(t,2)],now());delete a.acquisition;assert.throws(()=>validateCatalog(d.catalog,d.covers),/Edición inválida/);
});
test('candidato Wikidata se usa en lookup directo pero exige edición oficial y grupo exacto',async()=>{
 const {d,a,t}=fixture(false);delete d.covers[a.id];
 applyEditionRows(d,[t],[row(t,1),row(t,2)],now());
 for(const j of Object.values(d.queue.jobs))if(j!==t.job&&j.status!=='done')j.nextAttemptAt='2027-01-01';
 const urls=[];const client=new MusicBrainzClient({now,sleep:async()=>{},fetcher:async url=>{urls.push(url);return {ok:true,status:200,json:async()=>({id:rid,title:a.title,status:'Official','release-group':{id:a.id},media:[{position:1,'track-count':1,tracks:[{position:1,title:'Fixture'}]}]})};}});
 const r=await refresh(d,{client,now,maxJobs:1});assert.equal(r.added,1);assert.equal(urls.length,1);assert.match(urls[0],new RegExp('release/'+rid));assert.equal(a.trackEdition.releaseId,rid);
});
test('Wikidata completa listas aun con MusicBrainz en pausa; respeta pausa propia',async()=>{
 const {d,a,t}=fixture();d.queue.provider={blocked:true,nextEligibleAt:null,reason:'denegado'};
 for(const j of Object.values(d.queue.jobs))if(j!==t.job)j.wikidataNext='2027-01-01';
 const wd=new MusicBrainzClient({providerName:'Wikidata',now,sleep:async()=>{},fetcher:async()=>({ok:true,status:200,json:async()=>({results:{bindings:[row(t,1),row(t,2)]}})})});
 const r=await discoverEditions(d,{wd,now,maxJobs:12});assert.equal(r.tracklists,1);assert.equal(wd.requests,1);
 d.queue.expansion.providers.wikidata.blocked=true;await discoverEditions(d,{wd,now});assert.equal(wd.requests,1);assert.equal(a.tracks.length,2);
});
test('errores dispersos abren circuito temprano sin esperar veinte peticiones',async()=>{
 let n=0,t=now();const client=new MusicBrainzClient({now:()=>t,sleep:async ms=>{t+=ms;},random:()=>0,fetcher:async()=>++n%2?{ok:false,status:503,headers:{get:()=>null}}:{ok:true,status:200,json:async()=>({})}});
 // Sixth request succeeds, seventh error evaluates the moving window.
 for(let i=0;i<7;i++){if(i%2===0)await assert.rejects(()=>client.request('test'),/503/);else await client.request('test');}
 assert.match(client.stopReason,/Circuito abierto/);assert.equal(client.requests,7);
});
