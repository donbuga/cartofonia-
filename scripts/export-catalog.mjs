import {join} from 'node:path';
import {assertFloor,readJson,readStore,writeJson} from './catalog-store.mjs';
import {createPublication,verifyPublication,writePublication,initialBytes} from './publication.mjs';
const [storePath='.catalog-data/catalog-store',out='public/data',floorPath='data/migration-floor.json']=process.argv.slice(2);
const {catalog,covers,manifest}=await readStore(storePath);
assertFloor(catalog,covers,await readJson(floorPath));
const pub=createPublication(catalog,covers,manifest);
verifyPublication(pub,catalog,covers);
await writeJson(join(out,'catalog.json'),catalog); // local fixture, not deployed
await writeJson(join(out,'covers.json'),covers);
await writePublication(out,pub);
console.log('Exportado sin API:',manifest.snapshotId,JSON.stringify(manifest.coverage),'Índice y manifiesto gzip:',initialBytes(pub),'B');
