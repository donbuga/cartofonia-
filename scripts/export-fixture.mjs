// Local development only: production Pages explicitly exports catalog-data instead.
import {join} from 'node:path';
import {readJson,prepareStore,initialQueue} from './catalog-store.mjs';
import {createPublication,verifyPublication,writePublication,initialBytes} from './publication.mjs';
const out='public/data';
const [catalog,covers]=await Promise.all([readJson(join(out,'catalog.json')),readJson(join(out,'covers.json'))]);
const {manifest}=prepareStore({catalog,covers,queue:initialQueue(catalog),provenance:{kind:'local-development-fixture'}});
const pub=createPublication(catalog,covers,manifest);verifyPublication(pub,catalog,covers);await writePublication(out,pub);
console.log('Fixture local preparado:',manifest.coverage,'Índice y manifiesto gzip:',initialBytes(pub),'B');
