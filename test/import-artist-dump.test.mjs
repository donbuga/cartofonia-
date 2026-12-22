import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialQueue,prepareStore} from '../scripts/catalog-store.mjs';
import {artistTargets,applyArtistDump} from '../scripts/import-artist-dump.mjs';
import {dumpTargets} from '../scripts/import-dump.mjs';
const catalog=JSON.parse(await readFile(new URL('../public/data/catalog.json',import.meta.url)));
const covers=JSON.parse(await readFile(new URL('../public/data/covers.json',import.meta.url)));
const id='11111111-1111-4111-8111-111111111111',source='https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261222-001001/artist.tar.xz';
function fresh(){return {catalog:structuredClone(catalog),covers:structuredClone(covers),queue:{...initialQueue(catalog),expansion:{schemaVersion:1,countries:{CL:{offset:0,nextAttemptAt:null}},artists:{[id]:{id,country:'CL',qid:'Q12345',kind:'person',stage:'identity',offset:0,nextAttemptAt:null}},groups:{},providers:{}}},provenance:{kind:'test'}};}
const row={id,name:'Test artist',type:'Person',country:'CL','begin-area':{'iso-3166-1-codes':['CL']},relations:[{type:'wikidata',url:{resource:'https://www.wikidata.org/wiki/Q12345'}}]};
const report=(selected=1)=>({source,mode:'blocks',sha256:'a'.repeat(64),bytesReceived:1000,firstBlock:0,startBlock:0,endBlock:1,selected,previousCursor:null,cursor:{source,indexSha256:'b'.repeat(64),fileSize:10000,totalBlocks:100,memberStart:512,memberEnd:1000000,nextBlock:1,complete:false}});
test('valida identidad pendiente con Wikidata independiente, conserva catálogo publicado y habilita exploración de álbumes',async()=>{
 const d=fresh(),snapshot=prepareStore(d).manifest.snapshotId;
 assert.deepEqual(artistTargets(d).artistIds,[id]);assert.ok(!dumpTargets(d).artistIds.includes(id));
 const result=await applyArtistDump(d,[row],report());
 assert.equal(result.verified,1);assert.equal(d.queue.expansion.artists[id].stage,'discography');assert.deepEqual(d.queue.expansion.artists[id].artist.countries,['CL']);assert.ok(d.queue.expansion.artists[id].artist.originSources.includes(source));assert.ok(dumpTargets(d).artistIds.includes(id));assert.equal(prepareStore(d).manifest.snapshotId,snapshot);
 await assert.rejects(()=>applyArtistDump(d,[row],report()),/cursor/);
});
test('no verifica país, tipo, vínculo o identidad contradictorios',async()=>{
 for(const value of [{...row,country:'AR'},{...row,type:'Group'},{...row,'begin-area':{'iso-3166-1-codes':['AR']}},{...row,relations:[{type:'wikidata',url:{resource:'https://www.wikidata.org/wiki/Q12346'}}]},{...row,relations:[{type:'wikidata',url:{resource:'https://example.com/wiki/Q12345'}}]},{...row,id:'22222222-2222-4222-8222-222222222222'}]){
  const d=fresh();const result=await applyArtistDump(d,[value],report());assert.equal(result.verified,0);assert.equal(d.queue.expansion.artists[id].stage,'identity');
 }
 const d=fresh();assert.equal((await applyArtistDump(d,[row,{...row,country:'AR'}],report(2))).verified,0);
});
test('avanza sin coincidencias, rechaza selección incorrecta y nunca infiere un origen a partir del país de residencia',async()=>{
 const d=fresh();await assert.rejects(()=>applyArtistDump(d,[],report()),/Conteo/);assert.equal(d.queue.artistCursor,undefined);
 assert.equal((await applyArtistDump(d,[],report(0))).verified,0);assert.equal(d.queue.artistCursor.nextBlock,1);
 const other=fresh();delete other.queue.expansion.artists[id];assert.equal((await applyArtistDump(other,[row],report())).verified,0);
});
