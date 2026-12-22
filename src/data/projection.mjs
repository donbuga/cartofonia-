export function projectArtist(a){
 const {id,name,type,countries,originStatus,listenerCount,notoriety}=a;
 return {id,name,type,countries,originStatus,listenerCount,notoriety};
}
export function projectAlbum(a){
 const {id,title,year,artistIds,artistCredit,creditsComplete,genres,languages,instrumental}=a;
 return {id,title,year,artistIds,artistCredit,creditsComplete,genres,languages,instrumental,hasTracklist:a.hasTracklist??a.tracks.length>0,hasExactAlbumLink:a.hasExactAlbumLink??a.links.some(l=>l.kind==='exact-album')};
}
export function projectCatalog(c){
 return {schemaVersion:2,date:c.date,kind:c.kind,licenseNote:c.licenseNote,artists:c.artists.map(projectArtist),albums:c.albums.map(projectAlbum)};
}
export const shardOf=id=>id.slice(0,2);
export const snapshotPath=id=>'v2/'+id;
// Wire representation: integer references to artists and positional cover UUIDs.
// The in-memory index retains readable field names and the original identifiers.
const coverPrefix='https://coverartarchive.org/release/',coverSuffix='/front-250';
export function encodeIndex(catalog,covers,snapshotId){
 const refs=new Map(catalog.artists.map((a,i)=>[a.id,i]));
 const artists=catalog.artists;
 const albums=catalog.albums.map(a=>{
  const cover=covers[a.id];
  if(cover&&!/^https:\/\/coverartarchive\.org\/release\/[0-9a-f-]{36}\/front-250$/i.test(cover))throw Error('Portada no compatible con la publicación.');
  const ids=a.artistIds.map(id=>refs.get(id)??id);
  const credit=ids.length===1&&typeof ids[0]==='number'&&artists[ids[0]].name===a.artistCredit?null:a.artistCredit;
  return [a.id,a.title,a.year,ids,credit,a.creditsComplete,a.genres,a.languages,a.instrumental,a.hasTracklist,a.hasExactAlbumLink,cover?cover.slice(coverPrefix.length,-coverSuffix.length):null];
 });
 return {schemaVersion:2,snapshotId,catalog:{...catalog,albums}};
}
export function decodeIndex(wire){
 if(!wire||wire.schemaVersion!==2||!wire.catalog||!Array.isArray(wire.catalog.artists)||!Array.isArray(wire.catalog.albums))throw Error('Formato compacto del atlas inválido.');
 const {catalog,snapshotId}=wire,artists=catalog.artists,covers={};
 const albums=catalog.albums.map(row=>{
  if(!Array.isArray(row)||row.length!==12||!Array.isArray(row[3]))throw Error('Fila compacta del álbum inválida.');
  const [id,title,year,refs,credit,creditsComplete,genres,languages,instrumental,hasTracklist,hasExactAlbumLink,cover]=row;
  const artistIds=refs.map(v=>{
   if(typeof v==='string')return v;
   if(!Number.isInteger(v)||v<0||v>=artists.length)throw Error('Referencia a artista inválida.');
   return artists[v].id;
  });
  if(credit===null&&(refs.length!==1||typeof refs[0]!=='number'))throw Error('Crédito implícito inválido.');
  if(cover!==null){
   if(typeof cover!=='string'||!(/^[0-9a-f-]{36}$/i.test(cover)))throw Error('Identificador de portada inválido.');
   covers[id]=coverPrefix+cover+coverSuffix;
  }
  return {id,title,year,artistIds,artistCredit:credit===null?artists[refs[0]].name:credit,creditsComplete,genres,languages,instrumental,hasTracklist,hasExactAlbumLink};
 });
 return {schemaVersion:2,snapshotId,catalog:{...catalog,albums},covers};
}
