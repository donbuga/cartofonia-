import {join} from 'node:path';
import {assertFloor,readJson,readStore,writeJson} from './catalog-store.mjs';
const [storePath='.catalog-data/catalog-store',out='public/data',floorPath='data/migration-floor.json']=process.argv.slice(2);
const {catalog,covers,manifest}=await readStore(storePath);
assertFloor(catalog,covers,await readJson(floorPath));
// Keeping the v1 frontend contract avoids UI regressions during the migration.
await writeJson(join(out,'catalog.json'),catalog);
await writeJson(join(out,'covers.json'),covers);
await writeJson(join(out,'snapshot.json'),{schemaVersion:1,snapshotId:manifest.snapshotId,coverage:manifest.coverage,source:manifest.provenance});
console.log('Exportado sin API:',manifest.snapshotId,JSON.stringify(manifest.coverage));
