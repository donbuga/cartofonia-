import {afterEach,describe,it,expect,vi} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import {App} from '../src/App';
import {COLLECTION_KEY,parseCollection} from '../src/domain/collection';
import {data} from './fixture';

const firstCard=()=>document.querySelector<HTMLButtonElement>('#results .album-card')!;
const collectionButton=()=>screen.getByRole('button',{name:/Mi bitácora, /});
const dialog=()=>screen.getByRole('dialog');
const saveButton=()=>within(dialog()).getByRole('button',{name:'Guardar en mi bitácora'});
const close=()=>fireEvent.click(within(dialog()).getByRole('button',{name:'Cerrar ficha'}));
afterEach(()=>{vi.restoreAllMocks();localStorage.removeItem(COLLECTION_KEY);});
describe('Bitácora local',()=>{
 it('guarda desde la ficha, conserva al recargar, navega y permite quitar',()=>{
  const view=render(<App initialData={data}/>);const label=firstCard().getAttribute('aria-label')!;
  fireEvent.click(firstCard());fireEvent.click(saveButton());
  expect(within(dialog()).getByRole('button',{name:'Guardado en mi bitácora'})).toHaveAttribute('aria-pressed','true');
  expect(JSON.parse(localStorage.getItem(COLLECTION_KEY)!)).toHaveLength(1);
  close();view.unmount();render(<App initialData={data}/>);
  expect(collectionButton()).toHaveAccessibleName('Mi bitácora, 1 álbum guardado');fireEvent.click(collectionButton());
  expect(within(dialog()).getByRole('heading',{name:'Mi bitácora'})).toBeVisible();
  fireEvent.click(within(dialog()).getByRole('button',{name:label}));
  expect(within(dialog()).getByRole('button',{name:'Guardado en mi bitácora'})).toBeVisible();
  fireEvent.click(within(dialog()).getByRole('button',{name:/Volver/}));
  fireEvent.click(within(dialog()).getByRole('button',{name:/Quitar .* de mi bitácora/}));
  expect(within(dialog()).getByText('Aún no has guardado álbumes')).toBeVisible();
  expect(JSON.parse(localStorage.getItem(COLLECTION_KEY)!)).toEqual([]);
 });
 it('conserva un ID ausente y sincroniza cambios entre pestañas',()=>{
  localStorage.setItem(COLLECTION_KEY,JSON.stringify(['00000000-0000-0000-0000-000000000000']));
  render(<App initialData={data}/>);fireEvent.click(collectionButton());
  expect(within(dialog()).getByText(/1 álbum guardado no está disponible/)).toBeVisible();
  fireEvent(window,new StorageEvent('storage',{key:COLLECTION_KEY,newValue:JSON.stringify([data.catalog.albums[0].id])}));
  expect(within(dialog()).getByText('1', {exact:true})).toBeVisible();
  expect(within(dialog()).queryByText(/no está disponible/)).toBeNull();
 });
 it('funciona en memoria si el almacenamiento está bloqueado y lo comunica',()=>{
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('disabled');});
  render(<App initialData={data}/>);fireEvent.click(firstCard());fireEvent.click(saveButton());
  expect(within(dialog()).getByRole('alert')).toHaveTextContent('solo durarán durante esta visita');
  expect(within(dialog()).getByRole('button',{name:'Guardado en mi bitácora'})).toBeVisible();
 });
 it('valida formato y deduplica sin aceptar contenido arbitrario',()=>{
  const id=data.catalog.albums[0].id;expect(parseCollection(JSON.stringify([id,id]))).toEqual([id]);
  expect(()=>parseCollection('["<script>"]')).toThrow();expect(()=>parseCollection('{}')).toThrow();
 });
});
