import {expect,it,vi} from 'vitest';
import {render,screen,fireEvent,within} from '@testing-library/react';
import {App} from '../src/App';
import {data} from './fixture';
import {loadDataset,remoteDetails} from '../src/data/catalog';
import {encodeIndex,projectCatalog,shardOf} from '../src/data/projection.mjs';
import {coverage} from '../src/domain/engine';
const snapshotId='b'.repeat(64),catalog=projectCatalog(data.catalog),stats=coverage(data.catalog);
const manifest={schemaVersion:2,snapshotId,coverage:{...stats,countries:stats.countries.length,tracks:data.catalog.albums.reduce((n,a)=>n+a.tracks.length,0)}};
const record=data.catalog.albums.find(a=>a.tracks.length>0&&a.artistIds.some(id=>data.catalog.artists.some(x=>x.id===id)))!;
function fakeFetch(){
 return vi.fn(async(input:RequestInfo|URL):Promise<Response>=>{
  const path=String(input);
  let value:unknown;
  if(path.endsWith('snapshot.json'))value=manifest;
  else if(path.endsWith('map.json'))value=data.map;
  else if(path.endsWith('index.json'))value=encodeIndex(catalog,data.covers,snapshotId);
  else {
   const m=path.match(/\/(albums|artists)\/([a-f0-9]{2})\.json$/);
   if(!m)return {ok:false,status:404} as Response;
   const kind=m[1] as 'albums'|'artists',prefix=m[2];
   value={schemaVersion:2,snapshotId,kind,prefix,items:data.catalog[kind].filter(a=>shardOf(a.id)===prefix)};
  }
  return {ok:true,status:200,json:async()=>structuredClone(value)} as Response;
 });
}
it('carga inicialmente solo manifiesto, mapa e índice; abre y reutiliza fichas',async()=>{
 const fetcher=fakeFetch(),indexed=await loadDataset(new AbortController().signal,fetcher);
 expect(fetcher).toHaveBeenCalledTimes(3);
 expect(indexed.catalog.albums[0]).not.toHaveProperty('tracks');
 expect(indexed.catalog.artists[0]).not.toHaveProperty('originSources');
 history.replaceState(null,'','/?orden=alpha');
 render(<App initialData={indexed}/>);
 expect(fetcher).toHaveBeenCalledTimes(3);
 const card=document.querySelector<HTMLButtonElement>('#results .album-card')!;
 fireEvent.click(card);
 const dialog=screen.getByRole('dialog');
 expect(within(dialog).getByRole('status')).toHaveTextContent('Cargando ficha');
 expect(await within(dialog).findByText('Escuchar en otras plataformas')).toBeVisible();
 expect(within(dialog).getByRole('link',{name:/Buscar en YouTube Music/})).toBeVisible();
 expect(fetcher).toHaveBeenCalledTimes(4);
 const artist=dialog.querySelector<HTMLButtonElement>('.detail-artist-link')!;
 const name=artist.textContent!;
 fireEvent.click(artist);
 expect(await within(dialog).findByText('Discografía en Cartofonía')).toBeVisible();
 expect(within(dialog).getByRole('heading',{name})).toBeVisible();
 expect(fetcher).toHaveBeenCalledTimes(5);
 fireEvent.click(within(dialog).getByRole('button',{name:/Volver/}));
 expect(within(dialog).getByText('Escuchar en otras plataformas')).toBeVisible();
 expect(fetcher).toHaveBeenCalledTimes(5);
});
it('descarga y valida todas las fichas reales, incluyendo canciones y fuentes',async()=>{
 const fetcher=fakeFetch(),details=remoteDetails(snapshotId,catalog,fetcher,512);
 const albums=await Promise.all(data.catalog.albums.map(a=>details.album(a.id)));
 const artists=await Promise.all(data.catalog.artists.map(a=>details.artist(a.id)));
 expect(albums).toEqual(data.catalog.albums);expect(artists).toEqual(data.catalog.artists);
 const unique=new Set([...data.catalog.albums.map(a=>'albums/'+shardOf(a.id)),...data.catalog.artists.map(a=>'artists/'+shardOf(a.id))]);
 expect(fetcher).toHaveBeenCalledTimes(unique.size); // deduplicates concurrent calls to the same shard
});
it('rechaza un fragmento de otro snapshot y reintenta sin cachear el error',async()=>{
 const fetcher=fakeFetch();const valid=fakeFetch();
 fetcher.mockImplementationOnce(async(input)=>{
  const r=await valid(input),body=await r.json();body.snapshotId='c'.repeat(64);
  return {ok:true,json:async()=>body} as Response;
 });
 const details=remoteDetails(snapshotId,catalog,fetcher);
 await expect(details.album(record.id)).rejects.toThrow(/otra versión/);
 expect(details.peekAlbum(record.id)).toBeUndefined();
 expect(await details.album(record.id)).toEqual(record);
 expect(await details.album(record.id)).toEqual(record);
 expect(fetcher).toHaveBeenCalledTimes(2);
});
it('un fallo de red deja la ficha navegable y permite reintentar',async()=>{
 const fetcher=fakeFetch(),indexed=await loadDataset(new AbortController().signal,fetcher);
 fetcher.mockResolvedValueOnce({ok:false,status:503} as Response);
 render(<App initialData={indexed}/>);
 fireEvent.click(document.querySelector<HTMLButtonElement>('#results .album-card')!);
 const dialog=screen.getByRole('dialog');
 expect(await within(dialog).findByRole('alert')).toHaveTextContent('HTTP 503');
 fireEvent.click(within(dialog).getByRole('button',{name:'Reintentar ficha'}));
 expect(await within(dialog).findByText('Escuchar en otras plataformas')).toBeVisible();
});
it('rechaza datos incoherentes y limita la caché de fragmentos',async()=>{
 const fetcher=fakeFetch(),valid=fakeFetch();
 fetcher.mockImplementationOnce(async(input)=>{
  const r=await valid(input),body=await r.json();body.items[0].title='Incorrecto';
  return {ok:true,json:async()=>body} as Response;
 });
 const details=remoteDetails(snapshotId,catalog,fetcher,1);
 await expect(details.album(record.id)).rejects.toThrow(/incoherente/);
 await details.album(record.id);
 const other=data.catalog.albums.find(a=>shardOf(a.id)!==shardOf(record.id))!;
 await details.album(other.id);
 expect(details.peekAlbum(record.id)).toBeUndefined();
 await details.album(record.id);expect(fetcher).toHaveBeenCalledTimes(4);
});
