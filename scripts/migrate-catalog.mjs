// Run once against a verified copy of the previously published Pages artifact.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {albumCore,coverage,initialQueue,makeFloor,readJson,sha256,writeJson,writeStore} from './catalog-store.mjs';

const [publishedPath,publishedCoversPath,baselinePath,baselineCoversPath,storePath,floorPath]=process.argv.slice(2);
if(!floorPath)throw Error('Uso: migrate-catalog.mjs <catalogo publicado> <portadas publicadas> <catalogo base> <portadas base> <store> <floor>');
const [published,covers,base,baseCovers]=await Promise.all([publishedPath,publishedCoversPath,baselinePath,baselineCoversPath].map(readJson));
assert.deepEqual(published.artists,base.artists);
assert.deepEqual(published.albums.map(albumCore),base.albums.map(albumCore));
assert.deepEqual(covers,baseCovers);
for(const a of base.albums.filter(a=>a.tracks.length))assert.deepEqual(published.albums.find(x=>x.id===a.id),a);
const stats=coverage(published);
assert.deepEqual(stats,{artists:54,albums:226,countries:9,albumCountry:217,tracklists:155,tracks:1783});
const provenance={kind:'verified-pages-artifact',repository:'donbuga/cartofonia-',runId:50836730954,artifactId:17454091589,codeCommit:'0855707e3fee7e6893484bf70493a184f9c5d1c1',catalogSha256:sha256(await readFile(publishedPath)),coversSha256:sha256(await readFile(publishedCoversPath)),publishedAt:'2026-12-21T15:53:17Z'};
const floor=makeFloor(published,covers,provenance);
const manifest=await writeStore(storePath,{catalog:published,covers,queue:initialQueue(published),provenance});
await writeJson(floorPath,floor);
console.log('Migración preservada:',JSON.stringify(stats),'snapshot',manifest.snapshotId);
