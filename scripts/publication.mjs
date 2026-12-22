import {join} from 'node:path';
import {mkdir,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {projectCatalog,shardOf,snapshotPath,encodeIndex,decodeIndex} from '../src/data/projection.mjs';
import {canonical,validateCatalog,coverage} from './catalog-store.mjs';
const compact=v=>JSON.stringify(v)+'\n';
const check=(condition,message)=>{if(!condition)throw Error(message);};
export function createPublication(catalog,covers,manifest){
 validateCatalog(catalog,covers);
 check(/^[a-f0-9]{64}$/.test(manifest.snapshotId),'Identidad de snapshot inválida.');
 const snapshotId=manifest.snapshotId,root=snapshotPath(snapshotId);
 const wire=encodeIndex(projectCatalog(catalog),covers,snapshotId),index=decodeIndex(wire);
 const files=new Map([[root+'/index.json',compact(wire)]]);
 for(const kind of ['albums','artists']){
  const shards=new Map();
  for(const row of catalog[kind]){const key=shardOf(row.id);const items=shards.get(key)??[];items.push(row);shards.set(key,items);}
  for(const [prefix,items] of shards)files.set(root+'/'+kind+'/'+prefix+'.json',compact({schemaVersion:2,snapshotId,kind,prefix,items}));
 }
 const snapshot={schemaVersion:2,snapshotId,coverage:manifest.coverage,source:manifest.provenance};
 files.set('snapshot.json',compact(snapshot));
 return {files,index,snapshot,indexPath:root+'/index.json'};
}
export function verifyPublication(pub,catalog,covers){
 const {index,files,snapshot}=pub;
 check(snapshot.schemaVersion===2&&index.schemaVersion===2&&index.snapshotId===snapshot.snapshotId&&canonical(snapshot.coverage)===canonical(coverage(catalog)),'Manifiesto incoherente con el catálogo.');
 check(canonical(index.catalog)===canonical(projectCatalog(catalog))&&canonical(index.covers)===canonical(covers),'Índice distinto del catálogo verificado.');
 const root=snapshotPath(snapshot.snapshotId);
 for(const kind of ['albums','artists']){
  const actual=new Map();
  for(const [path,content] of files){
   if(!path.startsWith(root+'/'+kind+'/'))continue;
   const shard=JSON.parse(content);
   check(shard.snapshotId===snapshot.snapshotId&&shard.schemaVersion===2&&shard.kind===kind&&path===root+'/'+kind+'/'+shard.prefix+'.json','Fragmento con versión o ruta incorrecta.');
   for(const row of shard.items){check(!actual.has(row.id)&&shardOf(row.id)===shard.prefix,'Registro repetido o fuera del fragmento.');actual.set(row.id,row);}
  }
  check(actual.size===catalog[kind].length&&catalog[kind].every(row=>actual.has(row.id)&&canonical(row)===canonical(actual.get(row.id))),'La publicación perdió datos de '+kind+'.');
 }
}
export async function writePublication(out,pub){
 // Generated v2 directories only; the original store remains untouched.
 await rm(join(out,'v2'),{recursive:true,force:true});
 for(const [path,content] of pub.files){if(path==='snapshot.json')continue;await mkdir(join(out,path,'..'),{recursive:true});await writeFile(join(out,path),content);}
 await writeFile(join(out,'snapshot.json'),pub.files.get('snapshot.json'));
}
export async function readPublication(out){
 const manifest=JSON.parse(await readFile(join(out,'snapshot.json'),'utf8'));
 check(manifest.schemaVersion===2&&/^[a-f0-9]{64}$/.test(manifest.snapshotId),'Manifiesto de publicación inválido.');
 const root=snapshotPath(manifest.snapshotId);
 const files=new Map([['snapshot.json',await readFile(join(out,'snapshot.json'),'utf8')]]);
 const indexPath=root+'/index.json';files.set(indexPath,await readFile(join(out,indexPath),'utf8'));
 for(const kind of ['albums','artists']){
  let names;try{names=await readdir(join(out,root,kind));}catch(e){if(e.code==='ENOENT')names=[];else throw e;}
  for(const name of names){check(/^[a-f0-9]{2}\.json$/.test(name),'Nombre de fragmento inesperado.');const path=root+'/'+kind+'/'+name;files.set(path,await readFile(join(out,path),'utf8'));}
 }
 const index=decodeIndex(JSON.parse(files.get(indexPath)));
 check(index.schemaVersion===2&&index.snapshotId===manifest.snapshotId,'Índice y manifiesto incompatibles.');
 return {files,index,snapshot:manifest,indexPath};
}
export const compressedBytes=value=>gzipSync(value).length;
export const initialBytes=pub=>['snapshot.json',pub.indexPath].reduce((n,p)=>n+compressedBytes(pub.files.get(p)),0);
