import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialQueue,prepareStore,trackData} from '../scripts/catalog-store.mjs';
import {MusicBrainzClient,refresh,retryAfter,StopError} from '../scripts/refresh-catalog.mjs';
const c=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url)));
const covers=JSON.parse(await readFile(new URL('../public/data/covers.json',import.meta.url)));
const now0=Date.parse('2026-12-21T23:00:00Z');
const future='2027-01-01T00:00:00Z';
function data(){
 const catalog=structuredClone(c);
 const a=catalog.albums.find(a=>covers[a.id]&&!['705e96ab-3515-37d1-b3ce-629edc53ee16','2cb9b638-c7da-3896-92bc-5a1b4760a2eb'].includes(a.id));
 a.tracks=[];delete a.trackSource;delete a.trackEdition;const queue=initialQueue(catalog);
 for(const j of Object.values(queue.jobs))if(j.status==='pending'&&j.entityId!==a.id){j.status='retry';j.nextAttemptAt=future;}
 return {catalog,queue,covers:structuredClone(covers),provenance:{kind:'test'},target:a};
}
function harness(fetcher,opts={}){
 let t=now0;const starts=[];
 const now=()=>t,sleep=async ms=>{t+=ms;};
 const client=new MusicBrainzClient({fetcher:async(...args)=>{starts.push(t);return fetcher(...args);},now,sleep,random:()=>0,...opts});
 return {client,now,starts};
}
const response=(status,value,header=null)=>({ok:status>=200&&status<300,status,headers:{get:()=>header},json:async()=>value});
function release(a,cover){return {id:cover.split('/')[4],title:a.title,date:'2000',status:'Official','release-group':{id:a.id},media:[{position:1,'track-count':1,tracks:[{position:1,title:'Pista de prueba (solo fixture)',length:1234}]}]};}
test('adquiere una lista completa y no repite ni altera las verificadas',async()=>{
 const x=data(),before=x.catalog.albums.filter(a=>a.tracks.length).map(trackData);
 const {client,now}=harness(()=>response(200,release(x.target,x.covers[x.target.id])));
 const first=await refresh(x,{client,now});assert.equal(first.added,1);assert.equal(x.queue.jobs[x.target.id].status,'done');
 assert.equal(x.target.tracks[0].title,'Pista de prueba (solo fixture)');assert.deepEqual(x.catalog.albums.filter(a=>a.id!==x.target.id&&a.tracks.length).map(trackData),before);
 const id=prepareStore(x).manifest.snapshotId;const again=await refresh(x,{client,now});assert.equal(again.added,0);assert.equal(client.requests,1);assert.equal(prepareStore(x).manifest.snapshotId,id);
});
test('404 de la portada intenta una edición válida del mismo álbum, dejando intervalos',async()=>{
 const x=data();let n=0;
 const {client,now,starts}=harness(()=>++n===1?response(404,{}):response(200,{releases:[release(x.target,x.covers[x.target.id])]}));
 const r=await refresh(x,{client,now});assert.equal(r.added,1);assert.equal(starts.length,2);assert.ok(starts[1]-starts[0]>=2000);assert.equal(r.errors,0);
});
test('503 con Retry-After pausa la fuente y no pierde datos',async()=>{
 const x=data();const old=prepareStore(x).manifest.snapshotId;
 const {client,now}=harness(()=>response(503,{},'3600'),{budgetMs:60000});
 const r=await refresh(x,{client,now});assert.equal(r.errors,1);assert.equal(r.added,0);assert.equal(x.queue.jobs[x.target.id].status,'retry');assert.equal(x.queue.provider.blocked,false);assert.ok(Date.parse(x.queue.provider.nextEligibleAt)>=now0+3600000);assert.equal(prepareStore(x).manifest.snapshotId,old);
 const again=await refresh(x,{client,now});assert.equal(again.attempted,0);assert.equal(client.requests,1);
});
test('403 bloquea de forma persistente, no hay reintentos automáticos',async()=>{
 const x=data(),{client,now}=harness(()=>response(403,{}));const old=prepareStore(x).manifest.snapshotId;
 await refresh(x,{client,now});assert.equal(x.queue.provider.blocked,true);assert.equal(x.queue.jobs[x.target.id].status,'blocked');assert.equal(prepareStore(x).manifest.snapshotId,old);
 const second=harness(()=>response(200,{}));const r=await refresh(x,{client:second.client,now:second.now});assert.equal(r.attempted,0);assert.equal(second.client.requests,0);
 const third=harness(()=>response(200,release(x.target,x.covers[x.target.id])));const restored=await refresh(x,{client:third.client,now:third.now,resume:true});assert.equal(restored.added,1);assert.equal(x.queue.provider.blocked,false);
});
test('circuito se abre después de cuatro errores consecutivos sin ignorar límites',async()=>{
 const {client,starts}=harness(()=>response(503,{}),{budgetMs:120000});
 for(let i=0;i<4;i++)await assert.rejects(()=>client.request('test'),/HTTP 503/);
 assert.ok(starts.every((t,i)=>i===0||t-starts[i-1]>=2000));assert.ok(client.stopReason);await assert.rejects(()=>client.request('test'),StopError);assert.equal(client.requests,4);
});
test('respuestas incompletas cuentan como errores; circuito móvil agrega errores dispersos',async()=>{
 let count=0;const {client}=harness(()=>++count%5===0?response(200,{}):response(200,{releases:[]}),{budgetMs:120000});
 for(let i=1;i<=20;i++){const p=client.request('test',v=>Array.isArray(v.releases));if(i%5===0)await assert.rejects(()=>p,/incompleta/);else await p;}
 assert.equal(client.errors,4);assert.match(client.stopReason,/Circuito abierto/);
});
test('presupuesto de solicitudes impide consultas adicionales y Retry-After se interpreta',async()=>{
 const {client}=harness(()=>response(200,{}),{maxRequests:1});await client.request('test');await assert.rejects(()=>client.request('test'),StopError);assert.equal(retryAfter('90',now0),now0+90000);assert.equal(retryAfter('invalid',now0),null);
});
test('edición de otro grupo, bootleg y lista incompleta no se publican',async()=>{
 const x=data(),bad={...release(x.target,x.covers[x.target.id]),'release-group':{id:'00000000-0000-0000-0000-000000000000'}};
 const {client,now}=harness(url=>url.includes('release-group=')?response(200,{releases:[{...bad,'release-group':{id:x.target.id},status:'Bootleg'},{...bad,'release-group':{id:x.target.id},media:[{position:1,'track-count':2,tracks:[{position:1,title:'Incompleta'}]}]}]}):response(200,bad));
 const r=await refresh(x,{client,now});assert.equal(r.added,0);assert.equal(x.queue.jobs[x.target.id].status,'not-found');assert.equal(x.target.tracks.length,0);
});
