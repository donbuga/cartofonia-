import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {initialQueue,assertNoRegression,validateCatalog,prepareStore,writeStore,readStore,makeFloor,writeJson,sha256} from '../scripts/catalog-store.mjs';
import {applyDump,dumpTargets} from '../scripts/import-dump.mjs';
const base=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url)));
const covers=JSON.parse(await readFile(new URL('../public/data/covers.json',import.meta.url)));
const source={source:'https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261222-001001/release.tar.xz',mode:'prefix',sha256:'a'.repeat(64)};
const gid='22222222-2222-4222-8222-222222222222',rid='33333333-3333-4333-8333-333333333333';
const date='2026-12-22T00:00:00.000Z';
const fresh=()=>({catalog:structuredClone(base),covers:structuredClone(covers),queue:initialQueue(base),provenance:{kind:'fixture'}});
function artist(d){return d.catalog.artists.find(a=>a.originStatus==='confirmed'&&a.countries.length===1&&d.catalog.albums.filter(g=>g.artistIds.length===1&&g.artistIds[0]===a.id).length<10);}
function credit(a){return [{name:a.name,artist:{id:a.id,name:a.name},joinphrase:''}];}
function row(a,g=gid,r=rid){return {id:r,title:'Fixture edition',status:'Official',date:'1997-01-01','artist-credit':credit(a),'release-group':{id:g,title:'Fixture album','primary-type':'Album','secondary-types':[],'first-release-date':'1997','artist-credit':credit(a),genres:[{name:'Not copied'}]},'cover-art-archive':{front:true},media:[{position:1,'track-count':2,tracks:[{position:1,title:'Fixture 1',length:123},{position:2,title:'Fixture 2'}]}]};}
test('importa edición oficial con crédito exacto, lista completa, procedencia y portada; idempotente',async()=>{
 const d=fresh(),a=artist(d),before=structuredClone(d),r=row(a);
 const report=await applyDump(d,[r],source,{date});
 assert.equal(report.albumsAdded,1);assert.equal(report.tracklistsAdded,1);assert.equal(report.tracksAdded,2);
 const added=d.catalog.albums.find(a=>a.id===gid);assert.deepEqual(added.trackEdition.dataset,source);assert.deepEqual(added.genres,[]);assert.equal(added.year,1997);assert.equal(d.queue.jobs[gid].status,'done');assert.match(d.covers[gid],new RegExp(rid));
 assertNoRegression(before,d);const snapshot=prepareStore(d).manifest.snapshotId;
 assert.equal((await applyDump(d,[r],source,{date})).albumsAdded,0);assert.equal(prepareStore(d).manifest.snapshotId,snapshot);
});
test('rellena lista pendiente sin modificar campos del álbum, no reemplaza listas existentes',async()=>{
 const d=fresh(),a=artist(d),album=d.catalog.albums.find(g=>g.creditsComplete&&g.artistIds.length===1&&g.artistIds[0]===a.id);
 album.tracks=[];delete album.trackEdition;delete album.trackSource;d.queue=initialQueue(d.catalog);
 const before=structuredClone(d),report=await applyDump(d,[row(a,album.id)],source,{date});
 assert.equal(report.albumsAdded,0);assert.equal(report.tracklistsAdded,1);assertNoRegression(before,d);
 const old=structuredClone(album.tracks);await applyDump(d,[row(a,album.id,'44444444-4444-4444-8444-444444444444')],source,{date});assert.deepEqual(album.tracks,old);
});
test('rechaza bootleg, otro artista, grupo sin crédito, EP, posiciones incompletas, duplicadas o medios incompletos',async()=>{
 const d=fresh(),a=artist(d),r=row(a);
 const cases=[{...r,status:'Bootleg'},{...r,'artist-credit':credit({id:rid,name:'Other'})},{...r,'release-group':{...r['release-group'],'artist-credit':null}},{...r,'release-group':{...r['release-group'],'primary-type':'EP'}},{...r,media:[{...r.media[0],tracks:[{position:1,title:'Una'}]}]},{...r,media:[{...r.media[0],tracks:[{position:1,title:'Una'},{position:3,title:'Tres'}]}]},{...r,media:[{...r.media[0],tracks:[{position:1,title:'Una'},{position:1,title:'Dos'}]}]}];
 const snapshot=prepareStore(d).manifest.snapshotId;
 const result=await applyDump(d,cases,source,{date});assert.equal(result.albumsAdded,0);assert.equal(result.rejected,cases.length);assert.equal(prepareStore(d).manifest.snapshotId,snapshot);
});
test('acepta grupo pendiente solo si el crédito se verificó antes; un país ambiguo no entra',async()=>{
 const d=fresh(),a=artist(d),r=row(a);
 d.queue.expansion={schemaVersion:1,countries:{},artists:{[a.id]:{id:a.id,country:a.countries[0],stage:'discography',offset:0,nextAttemptAt:null}},groups:{[gid]:{id:gid,artistId:a.id,artistCredit:a.name,title:'Fixture album',year:1997,secondaryTypes:[],genres:[],nextAttemptAt:null,status:'pending'}},providers:{}};
 const x=await applyDump(d,[{...r,'release-group':{...r['release-group'],'artist-credit':null}}],source,{date});
 assert.equal(x.albumsAdded,1);assert.equal(d.queue.expansion.groups[gid].status,'done');
 const other=fresh();const ar=artist(other);ar.originStatus='ambiguous';assert.ok(!dumpTargets(other).artistIds.includes(ar.id));assert.equal((await applyDump(other,[row(ar)],source,{date})).albumsAdded,0);
});
test('selección determinista y límite de nuevos álbumes',async()=>{
 const d=fresh(),a=artist(d),r=row(a),later={...r,id:'55555555-5555-4555-8555-555555555555',date:'2000'};
 const x=await applyDump(d,[later,r],source,{date,maxNew:1});assert.equal(x.albumsAdded,1);assert.equal(d.catalog.albums.find(v=>v.id===gid).trackEdition.releaseId,rid);
 const o=fresh();assert.equal((await applyDump(o,[r],source,{date,maxNew:0})).albumsAdded,0);
});
test('rechaza metadatos de procedencia falsos y selección alterada; preview no escribe',async()=>{
 const d=fresh(),a=artist(d),dir=await mkdtemp(join(tmpdir(),'cartofonia-dump-'));
 try{
  const root=join(dir,'store'),sel=join(dir,'selection.ndjson'),rep=join(dir,'report.json'),floor=join(dir,'floor.json');
  const snapshot=(await writeStore(root,d)).snapshotId;await writeJson(floor,makeFloor(d.catalog,d.covers,{}));
  const content=JSON.stringify(row(a))+'\n';await writeFile(sel,content);await writeJson(rep,{...source,selected:1,selectedSha256:sha256(content)});
  let proc=spawnSync(process.execPath,['scripts/import-dump.mjs','preview',root,sel,rep,floor],{encoding:'utf8'});assert.equal(proc.status,0,proc.stderr);assert.equal(JSON.parse(proc.stdout).albumsAdded,1);assert.equal((await readStore(root)).manifest.snapshotId,snapshot);
  await writeFile(sel,content+'\n');proc=spawnSync(process.execPath,['scripts/import-dump.mjs','apply',root,sel,rep,floor],{encoding:'utf8'});assert.notEqual(proc.status,0);assert.match(proc.stderr,/Hash de selección inválido/);assert.equal((await readStore(root)).manifest.snapshotId,snapshot);
  await assert.rejects(()=>applyDump(d,[row(a)],{...source,source:'https://example.com/dump'}),/Procedencia/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
const blockReport=(previous=null,start=4,end=8)=>({...source,mode:'blocks',firstBlock:start-1,startBlock:start,endBlock:end,bytesReceived:1000000,previousCursor:previous,cursor:{source:source.source,indexSha256:'b'.repeat(64),fileSize:23000000000,totalBlocks:2000,memberStart:512,memberEnd:50000000000,nextBlock:end,complete:false}});
test('cursor avanza aunque no haya coincidencias, sin cambiar el snapshot publicado',async()=>{
 const d=fresh(),before=prepareStore(d).manifest.snapshotId,r=blockReport();
 await applyDump(d,[],r,{date});assert.deepEqual(dumpTargets(d).bulkCursor,r.cursor);assert.equal(prepareStore(d).manifest.snapshotId,before);
 await assert.rejects(()=>applyDump(d,[],r,{date}),/obsoleto/);
 await assert.rejects(()=>applyDump(d,[],blockReport(r.cursor,6,9),{date}),/incoherente/);
 const next=blockReport(r.cursor,8,12);
 await applyDump(d,[],next,{date});assert.deepEqual(dumpTargets(d).bulkCursor,next.cursor);
});
test('bloques conservan procedencia del rango y no avanzan si exceden el presupuesto',async()=>{
 const d=fresh(),a=artist(d),r=blockReport(),result=await applyDump(d,[row(a)],r,{date});
 assert.equal(result.albumsAdded,1);assert.deepEqual(d.catalog.albums.find(v=>v.id===gid).trackEdition.dataset,{source:source.source,mode:'blocks',sha256:source.sha256,indexSha256:r.cursor.indexSha256,firstBlock:4,endBlock:8});
 const other=fresh();await assert.rejects(()=>applyDump(other,[row(artist(other))],r,{date,maxNew:0}),/presupuesto/);assert.equal(other.queue.bulkCursor,undefined);
});
