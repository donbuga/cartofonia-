import type { Catalog } from '../domain/engine';
export type GeoCountry={code:string;name:string;region:string;path:string;anchor:[number,number]};
export type Geography={countries:GeoCountry[];graticule:string[];extraCountryCodes?:string[];source:string};
export type Dataset={catalog:Catalog;map:Geography;covers:Record<string,string>};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function validateCatalog(c:Catalog):Catalog {
 if(c.schemaVersion!==1||!Array.isArray(c.artists)||!Array.isArray(c.albums))throw Error('El formato del catálogo no es compatible.');
 const artists=new Set<string>(),albums=new Set<string>();
 for(const a of c.artists){
  if(!uuid.test(a.id)||artists.has(a.id)||!a.name)throw Error('Identidad artística inválida.');
  artists.add(a.id);
  if(a.originStatus==='confirmed'&&(!a.countries.length||!a.originSources.length||a.countries.some(v=>!/^[A-Z]{2}$/.test(v))))throw Error('Origen confirmado sin evidencia.');
  if(a.listenerCount!==null&&(!Number.isInteger(a.listenerCount)||a.listenerCount<0||!a.popularitySource))throw Error('Métrica sin fuente.');
  if(a.notoriety!=='unknown'&&a.listenerCount===null)throw Error('Notoriedad sin métrica.');
 }
 for(const a of c.albums){
  if(!uuid.test(a.id)||albums.has(a.id)||!a.title||!a.artistIds.length)throw Error('Grupo de lanzamiento inválido.');
  albums.add(a.id);
  if(a.creditsComplete&&a.artistIds.some(id=>!artists.has(id)))throw Error('Créditos incompletos.');
  if(a.year!==null&&(!Number.isInteger(a.year)||a.year<1000||a.year>2100))throw Error('Año inválido.');
  if(a.instrumental==='confirmed'&&(!a.instrumentalEvidence.length||a.languages.length))throw Error('Instrumental sin evidencia.');
  if(a.genres.length&&!a.genreEvidence.length||a.languages.length&&!a.languageEvidence.length)throw Error('Metadato sin procedencia.');
  if(a.links.some(l=>!l.url.startsWith('https://')))throw Error('Enlace inseguro.');
 }
 return c;
}
export function validateGeography(m:Geography):Geography{
 if(!Array.isArray(m.countries)||!Array.isArray(m.graticule)||m.countries.some(c=>!c.code||!c.name||typeof c.path!=='string'||!Array.isArray(c.anchor)||c.anchor.length!==2||c.anchor.some(v=>!Number.isFinite(v))))throw Error('Formato cartográfico inválido.');
 return m;
}
export function coverRefs(raw:Record<string,string>):Record<string,string>{
 return Object.fromEntries(Object.entries(raw).filter(([id,url])=>uuid.test(id)&&/^https:\/\/coverartarchive\.org\/release\/[0-9a-f-]{36}\/front-250$/i.test(url)));
}
async function loadJson<T>(path:string,signal:AbortSignal):Promise<T>{
 const response=await fetch(import.meta.env.BASE_URL+'data/'+path,{signal});
 if(!response.ok)throw Error('No se pudo cargar '+path+' (HTTP '+response.status+').');
 return await response.json() as T;
}
export async function loadDataset(signal:AbortSignal):Promise<Dataset>{
 const [catalog,map,covers]=await Promise.all([loadJson<Catalog>('catalog.json',signal),loadJson<Geography>('map.json',signal),loadJson<Record<string,string>>('covers.json',signal)]);
 return {catalog:validateCatalog(catalog),map:validateGeography(map),covers:coverRefs(covers)};
}
