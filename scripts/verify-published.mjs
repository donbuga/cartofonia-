import {readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {readJson} from './catalog-store.mjs';
import {readPublication,verifyPublication,initialBytes,compressedBytes} from './publication.mjs';
const dir='dist/data',source='public/data';
const [catalog,covers,pub,built]=await Promise.all([readJson(join(source,'catalog.json')),readJson(join(source,'covers.json')),readPublication(source),readPublication(dir)]);
// Vite copies all public assets. Explicitly discard the local test/standalone fixtures.
await rm(join(dir,'catalog.json'),{force:true});await rm(join(dir,'covers.json'),{force:true});
verifyPublication(built,catalog,covers);
if(pub.files.size!==built.files.size||[...pub.files].some(([p,content])=>built.files.get(p)!==content))throw Error('Artefacto distinto de la publicación exportada.');
const map=await readFile(join(dir,'map.json'));
if(!map.equals(await readFile(join(source,'map.json'))))throw Error('Mapa distinto del original.');
const initialGzip=initialBytes(built)+compressedBytes(map);
console.log(JSON.stringify({snapshotId:built.snapshot.snapshotId,coverage:built.snapshot.coverage,initialDataGzip:initialGzip,detailShards:built.files.size-2,fullCatalogGzip:compressedBytes(await readFile(join(source,'catalog.json')))},null,2));
