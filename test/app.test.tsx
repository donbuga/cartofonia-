import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,within} from '@testing-library/react';
import {App} from '../src/App';
import {data} from './fixture';
import {eligibleAlbums,coverage} from '../src/domain/engine';
import {encodeIndex,projectCatalog} from '../src/data/projection.mjs';
import {PAGE_SIZE} from '../src/domain/exploration';
const albumCount=(country?:string)=>eligibleAlbums(data.catalog,country?{countries:[country]}:{}).length+' álbumes';
const secondPage='Página 2 de '+Math.ceil(data.catalog.albums.length/PAGE_SIZE);
const count=(text:string)=>expect(screen.getByRole('status')).toHaveTextContent(text);
function filter(name:RegExp,value:RegExp){fireEvent.click(screen.getByRole('button',{name}));const dlg=screen.getByRole('dialog');fireEvent.click(within(dlg).getByRole('checkbox',{name:value}));fireEvent.click(within(dlg).getByRole('button',{name:'Ver resultados'}));}
describe('Interfaz React',()=>{
 it('usa un marcador accesible de Chile con coordenadas verificadas, en vez del centro de su polígono',()=>{
  render(<App initialData={data}/>);
  const marker=screen.getByRole('button',{name:'Chile'});
  expect(marker.tagName.toLowerCase()).toBe('circle');
  expect(marker.closest('g')).toHaveAttribute('data-code','CL');
  expect(document.querySelector('path[data-code="CL"]')).toHaveAttribute('aria-hidden','true');
  fireEvent.keyDown(marker,{key:'Enter'});
  expect(screen.getByRole('button',{name:'Quitar Chile'})).toBeVisible();
  expect(marker).toHaveAttribute('aria-pressed','true');
  expect(screen.getByRole('button',{name:'Argentina'})).toHaveAttribute('aria-pressed','false');
 });
 it('permite seleccionar Chile en el mapa y limpiar',()=>{
  render(<App initialData={data}/>);count(albumCount());
  const chile=screen.getByRole('button',{name:'Chile'});fireEvent.click(chile);count(albumCount('CL'));expect(chile).toHaveAttribute('aria-pressed','true');
  expect(location.search).toContain('pais=CL');
  fireEvent.click(screen.getByRole('button',{name:'Quitar Chile'}));count(albumCount());
 });
 it('combina países e instrumental; cambia a artistas y abre la ficha',()=>{
  render(<App initialData={data}/>);filter(/País de origen/,/Brasil/);count(albumCount('BR'));
  filter(/Idioma \/ instrumental/,/Exclusivamente instrumental/);count('3 álbumes');
  fireEvent.click(screen.getByRole('button',{name:'Artistas'}));count('1 artista');
  fireEvent.click(screen.getByRole('button',{name:'Baden Powell'}));
  const dialog=screen.getByRole('dialog');expect(within(dialog).getByRole('heading',{name:'Baden Powell'})).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button',{name:'Cerrar ficha'}));expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 });
 it('muestra vacío y deshabilita azar filtrado',()=>{
  render(<App initialData={data}/>);filter(/País de origen/,/Antártida/);count('0 álbumes');expect(screen.getByText('No encontramos coincidencias')).toBeVisible();
  expect(screen.getByRole('button',{name:/Azar con filtros/})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Restablecer filtros'}));count(albumCount());
 });
 it('navega una ficha de álbum a artista y atrás',()=>{
  render(<App initialData={data}/>);const card=document.querySelector<HTMLButtonElement>('#results .album-card')!;fireEvent.click(card);
  const dialog=screen.getByRole('dialog');expect(within(dialog).getByText('Escuchar en otras plataformas')).toBeVisible();
  expect(within(dialog).getByRole('link',{name:/Buscar en Spotify/})).toHaveAttribute('target','_blank');
  const artist=dialog.querySelector<HTMLButtonElement>('.detail-artist-link')!;
  const name=artist.textContent!;fireEvent.click(artist);expect(within(dialog).getByRole('heading',{name})).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button',{name:/Volver/}));expect(within(dialog).getByText('Escuchar en otras plataformas')).toBeVisible();
 });
 it('mantiene orden y página al cambiar solo hash; abre azar global',()=>{
  render(<App initialData={data}/>);fireEvent.click(screen.getByRole('button',{name:'Página siguiente'}));
  expect(screen.getByText(secondPage)).toBeVisible();
  history.pushState(null,'','#explorar');fireEvent(window,new PopStateEvent('popstate'));
  expect(screen.getByText(secondPage)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:/Sorpréndeme/}));expect(screen.getByRole('dialog')).toBeVisible();
 });
 it('restaura consulta de URL',()=>{
  history.replaceState(null,'','/?pais=CL');render(<App initialData={data}/>);count(albumCount('CL'));expect(screen.getByRole('button',{name:'Quitar Chile'})).toBeVisible();
 });
 it('propaga un error de carga y permite reintentar',async()=>{
  const stub=vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:false,status:503} as Response);
  render(<App/>);expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar el atlas');
  const snapshotId='a'.repeat(64),stats=coverage(data.catalog);
  stub.mockImplementation(async(url)=>({ok:true,json:async()=>String(url).endsWith('snapshot.json')?{schemaVersion:2,snapshotId,coverage:{...stats,countries:stats.countries.length,tracks:data.catalog.albums.reduce((n,a)=>n+a.tracks.length,0)}}:String(url).endsWith('map.json')?data.map:encodeIndex(projectCatalog(data.catalog),data.covers,snapshotId)}) as Response);
  fireEvent.click(screen.getByRole('button',{name:'Reintentar'}));expect(await screen.findByText('El mundo suena distinto.')).toBeVisible();stub.mockRestore();
 });
});
it('previsualiza coincidencias de cada filtro con los demás criterios activos',()=>{
 render(<App initialData={data}/>);fireEvent.click(screen.getByRole('button',{name:'Chile'}));fireEvent.click(screen.getByRole('button',{name:/Década/}));
 const dlg=screen.getByRole('dialog'),counts=within(dlg).getAllByRole('checkbox');
 expect(within(dlg).getByText(eligibleAlbums(data.catalog,{countries:['CL']}).length+' álbumes coinciden con esta selección')).toBeVisible();
 const chosen=counts.find(c=>c.closest('label')?.textContent?.startsWith('1970–1979'))!;
 fireEvent.click(chosen);
 const n=eligibleAlbums(data.catalog,{countries:['CL'],decades:[1970]}).length;
 expect(within(dlg).getByText(n+(n===1?' álbum coincide':' álbumes coinciden')+' con esta selección')).toBeVisible();
 fireEvent.click(within(dlg).getByRole('button',{name:'Ver resultados'}));count(n+(n===1?' álbum':' álbumes'));
});
it('permite abrir una ficha por su URL pública y mantiene los filtros al cerrarla',()=>{
 const album=data.catalog.albums[0];history.replaceState(null,'','/?pais=CL&album='+album.id);render(<App initialData={data}/>);
 const dlg=screen.getByRole('dialog');expect(within(dlg).getByRole('heading',{name:album.title})).toBeVisible();
 fireEvent.click(within(dlg).getByRole('button',{name:'Cerrar ficha'}));expect(location.search).toBe('?pais=CL');count(albumCount('CL'));
});
it('publica el enlace de la ficha y proporciona una dirección copiable',()=>{
 render(<App initialData={data}/>);fireEvent.click(document.querySelector<HTMLButtonElement>('#results .album-card')!);
 expect(new URLSearchParams(location.search).get('album')).toMatch(/^[0-9a-f-]{36}$/);
 const dlg=screen.getByRole('dialog');fireEvent.click(within(dlg).getByRole('button',{name:/Compartir ficha/}));
 expect(within(dlg).getByRole('textbox',{name:'Enlace directo a esta ficha'})).toHaveValue(location.origin+location.pathname+'?album='+new URLSearchParams(location.search).get('album'));
});
it('el azar no repite álbumes de la selección antes de agotarla',()=>{
 render(<App initialData={data}/>);fireEvent.click(screen.getByRole('button',{name:'Chile'}));
 const picks=new Set<string>();
 for(let i=0;i<3;i++){fireEvent.click(screen.getByRole('button',{name:/Azar con filtros/}));picks.add(new URLSearchParams(location.search).get('album')!);fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Cerrar ficha'}));}
 expect(picks.size).toBe(3);
});
