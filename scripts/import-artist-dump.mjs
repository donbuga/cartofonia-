import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {ARTIST_DUMP_SOURCE,MBID,validBulkCursor,canonical,assertFloor,assertNoRegression,validateQueue,readStore,writeStore,readJson,writeJson} from './catalog-store.mjs';
import {verifiedArtist} from './expand-catalog.mjs';

const hashPattern=/^[a-f0-9]{64}$/;
export function artistTargets(data){
 const known=new Set(data.catalog.artists.map(a=>a.id));
 return {artistIds:Object.values(data.queue.expansion?.artists??{}).filter(j=>j.stage==='identity'&&!known.has(j.id)&&MBID.test(j.id)&&/^Q[1-9]\d*$/.test(j.qid)&&['person','group'].includes(j.kind)).map(j=>j.id).sort(),bulkCursor:data.queue.artistCursor??null};
}
export async function applyArtistDump(data,rows,report,{date=new Date().toISOString()}={}){
 const c=report.cursor,previous=data.queue.artistCursor??null,integer=v=>Number.isSafeInteger(v)&&v>=0;
 if(report.mode!=='blocks'||!validBulkCursor(c,ARTIST_DUMP_SOURCE)||c.source!==report.source||!hashPattern.test(report.sha256)||canonical(report.previousCursor)!==canonical(previous)||!integer(report.startBlock)||!integer(report.firstBlock)||report.firstBlock>report.startBlock||!integer(report.endBlock)||report.endBlock<report.startBlock||report.endBlock!==c.nextBlock||(!c.complete&&report.endBlock===report.startBlock)||!integer(report.bytesReceived)||report.bytesReceived<24||report.bytesReceived>256*1024*1024)throw Error('Procedencia, rango o cursor de artistas inválido');
 if(previous&&(previous.source>c.source||(previous.source===c.source&&(['indexSha256','fileSize','totalBlocks','memberStart','memberEnd'].some(k=>previous[k]!==c[k])||previous.nextBlock!==report.startBlock||(previous.complete&&!c.complete)))))throw Error('Avance del cursor de artistas incoherente');
 const prior=structuredClone(data),jobs=data.queue.expansion?.artists??{},targets=new Set(artistTargets(data).artistIds);
 const candidates=new Map(),conflicts=new Set(),stats={scanned:0,verified:0,incompatible:0,ignored:0};
 for await(const row of rows){
  stats.scanned++;if(stats.scanned>20000)throw Error('Selección de artistas fuera de presupuesto');
  if(!targets.has(row?.id)){stats.ignored++;continue;}
  const j=jobs[row.id];
  // Preserve the existing independent Wikidata origin policy, and refuse malformed Wikidata links.
  const relations=row.relations;
  const links=Array.isArray(relations)&&relations.every(r=>r?.type==='wikidata'&&/^https?:\/\/(www\.)?wikidata\.org\/wiki\/Q[1-9]\d*$/.test(r.url?.resource));
  const normalized=links?verifiedArtist(row,j):null;
  if(!normalized){conflicts.add(row.id);stats.incompatible++;continue;}
  if(candidates.has(row.id)&&canonical(candidates.get(row.id))!==canonical(normalized))conflicts.add(row.id);
  candidates.set(row.id,normalized);
 }
 if(stats.scanned!==report.selected||(report.startBlock===report.endBlock&&stats.scanned))throw Error('Conteo de artistas incoherente');
 for(const [id,artist] of candidates){
  if(conflicts.has(id))continue;
  const j=jobs[id];
  artist.originSources.push(c.source);
  j.artist=artist;j.stage='discography';j.attempts=0;j.lastAttemptAt=date;j.nextAttemptAt=null;j.reason=null;
  j.identityDataset={source:c.source,sha256:report.sha256,indexSha256:c.indexSha256,firstBlock:report.startBlock,endBlock:report.endBlock};
  stats.verified++;
 }
 data.queue.artistCursor=structuredClone(c);
 validateQueue(data.queue,data.catalog);assertNoRegression(prior,data);
 return {...stats,conflicts:conflicts.size,cursor:c,bytesReceived:report.bytesReceived};
}
async function main(){
 const [command,root,selection,reportFile,floorPath='data/migration-floor.json']=process.argv.slice(2),data=await readStore(root);
 if(command==='targets'){await writeJson(selection,artistTargets(data));return;}
 if(!['preview','apply'].includes(command))throw Error('Uso: targets STORE TARGETS | preview/apply STORE SELECTION REPORT [FLOOR]');
 const report=await readJson(reportFile),floor=await readJson(floorPath);
 assertFloor(data.catalog,data.covers,floor);
 const bytes=await readFile(selection);if(bytes.length>128*1024*1024||createHash('sha256').update(bytes).digest('hex')!==report.selectedSha256)throw Error('Hash de selección inválido');
 async function* rows(){for await(const line of createInterface({input:createReadStream(selection),crlfDelay:Infinity}))if(line.trim())yield JSON.parse(line);}
 const result=await applyArtistDump(data,rows(),report);
 assertFloor(data.catalog,data.covers,floor);
 if(command==='apply')await writeStore(root,data);
 console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
