import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertFloor,assertNoRegression,coverage,initialQueue,makeFloor,prepareStore,readStore,validateCatalog,validateQueue,writeStore} from '../scripts/catalog-store.mjs';
const c=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url)));
const covers=JSON.parse(await readFile(new URL('../public/data/covers.json',import.meta.url)));
const fixture=()=>({catalog:structuredClone(c),covers:structuredClone(covers),queue:initialQueue(c),provenance:{kind:'test'}});
test('fragmentos verificables conservan registros, créditos, portadas y orden',async()=>{
 const x=fixture(),dir=await mkdtemp(join(tmpdir(),'cartofonia-test-'));
 try{const manifest=await writeStore(join(dir,'store'),x),loaded=await readStore(join(dir,'store'));assert.deepEqual(loaded.catalog,x.catalog);assert.deepEqual(loaded.covers,x.covers);assert.deepEqual(loaded.queue,x.queue);assert.equal(manifest.snapshotId,loaded.manifest.snapshotId);assert.deepEqual(coverage(loaded.catalog),coverage(c));}finally{await rm(dir,{recursive:true,force:true});}
});
test('detecta contenido corrupto antes de exportar',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cartofonia-test-'));
 try{const root=join(dir,'store');await writeStore(root,fixture());await writeFile(join(root,'albums','0.ndjson'),'{}\n');await assert.rejects(()=>readStore(root),/Hash de archivo incorrecto/);}finally{await rm(dir,{recursive:true,force:true});}
});
test('la cola se persiste sin cambiar el identificador del catálogo publicado',()=>{
 const x=fixture();const album=x.catalog.albums[0];album.tracks=[];delete album.trackSource;delete album.trackEdition;x.queue=initialQueue(x.catalog);const a=prepareStore(x).manifest;
 const job=x.queue.jobs[album.id];job.status='retry';job.attempts++;job.nextAttemptAt='2026-12-22T00:00:00.000Z';
 const b=prepareStore(x).manifest;assert.equal(a.snapshotId,b.snapshotId);assert.notEqual(a.files['queue.json'].sha256,b.files['queue.json'].sha256);
});
test('rechaza pérdida de pistas, artistas, metadatos y referencias de portada',()=>{
 const x=fixture(),floor=makeFloor(x.catalog,x.covers,{}),album=x.catalog.albums.find(a=>a.tracks.length);
 assertFloor(x.catalog,x.covers,floor);
 const mutated=structuredClone(x);mutated.catalog.albums.find(a=>a.id===album.id).tracks.pop();assert.throws(()=>assertFloor(mutated.catalog,mutated.covers,floor),/Regresión de lista/);
 const b=structuredClone(x);b.catalog.artists.pop();assert.throws(()=>assertNoRegression(x,b),/Regresión de artista/);
 const d=structuredClone(x);d.catalog.albums[0].title+=' incorrecto';assert.throws(()=>assertNoRegression(x,d),/Regresión de álbum/);
 const e=structuredClone(x);delete e.covers[Object.keys(e.covers)[0]];assert.throws(()=>assertNoRegression(x,e),/Regresión de portadas/);
});
test('rechaza posiciones duplicadas, créditos inventados y estado de cola incoherente',()=>{
 const x=fixture(),a=x.catalog.albums.find(a=>a.tracks.length);a.tracks.push(a.tracks[0]);assert.throws(()=>validateCatalog(x.catalog,x.covers),/Posición repetida/);
 const y=fixture(),b=y.catalog.albums.find(a=>a.creditsComplete);b.artistIds=['00000000-0000-0000-0000-000000000000'];assert.throws(()=>validateCatalog(y.catalog,y.covers),/Créditos incompletos/);
 const z=fixture(),j=Object.values(z.queue.jobs)[0];j.status=j.status==='done'?'pending':'done';assert.throws(()=>validateQueue(z.queue,z.catalog),/Cola y lista incoherentes/);
});
test('escritura inválida no sustituye el checkpoint anterior',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cartofonia-test-')),root=join(dir,'store');
 try{const x=fixture(),a=await writeStore(root,x);delete x.queue.jobs[x.catalog.albums[0].id];await assert.rejects(()=>writeStore(root,x),/Cola no cubre/);assert.equal((await readStore(root)).manifest.snapshotId,a.snapshotId);}finally{await rm(dir,{recursive:true,force:true});}
});
