import {describe,it,expect} from 'vitest';
import {render,screen,within} from '@testing-library/react';
import {AlbumSearchLinks,TrackList} from '../src/components/TrackList';
import {searchUrl} from '../src/domain/listening';
import {data} from './fixture';
import type {Album} from '../src/domain/engine';
const existing=data.catalog.albums.find(a=>a.id==='705e96ab-3515-37d1-b3ce-629edc53ee16')!;
describe('Canciones y búsquedas externas',()=>{
 it('ofrece tres plataformas diferentes para el álbum',()=>{
  render(<AlbumSearchLinks album={existing}/>);
  const youtube=screen.getByRole('link',{name:'Buscar en YouTube ↗'});
  const music=screen.getByRole('link',{name:'Buscar en YouTube Music ↗'});
  expect(youtube).toHaveAttribute('href',searchUrl('youtube',existing.artistCredit,existing.title,'album'));
  expect(music).toHaveAttribute('href',searchUrl('youtubeMusic',existing.artistCredit,existing.title,'album'));
  expect(music).toHaveAttribute('target','_blank');
  expect(screen.getByRole('link',{name:'Buscar en Spotify ↗'})).toBeVisible();
 });
 it('lista canciones reales en orden y genera búsquedas por canción, no por álbum',()=>{
  render(<TrackList album={existing}/>);
  const list=screen.getByRole('list',{name:'Canciones del álbum'});
  expect(within(list).getAllByRole('listitem')).toHaveLength(existing.tracks.length);
  const t=existing.tracks[0];
  const s=within(list).getByRole('link',{name:'Buscar '+t.title+' en Spotify'});
  const y=within(list).getByRole('link',{name:'Buscar '+t.title+' en YouTube Music'});
  expect(s).toHaveAttribute('href',searchUrl('spotify',existing.artistCredit,t.title,'track'));
  expect(y).toHaveAttribute('href',searchUrl('youtubeMusic',existing.artistCredit,t.title,'track'));
  expect(s).toHaveAttribute('rel','noopener noreferrer');
  expect(screen.getByRole('link',{name:'Fuente de la lista ↗'})).toBeVisible();
 });
 it('identifica Wikidata como fuente real de una lista y mantiene búsquedas por pista',()=>{
  const album:Album={...existing,tracks:[{position:1,title:'Pista de prueba'}],trackSource:'https://www.wikidata.org/wiki/Q2',trackEdition:{releaseId:'00000000-0000-0000-0000-000000000001',title:existing.title,date:'',provider:'wikidata',wikidataId:'Q2'}};
  render(<TrackList album={album}/>);
  expect(screen.getByRole('link',{name:'Wikidata ↗'})).toHaveAttribute('href',album.trackSource);
  expect(screen.getByRole('link',{name:'Buscar Pista de prueba en YouTube Music'})).toBeVisible();
 });
 it('identifica una lista importada desde el volcado y conserva los enlaces de cada pista',()=>{
  const releaseId='00000000-0000-0000-0000-000000000001';
  const album:Album={...existing,tracks:[{position:1,disc:1,title:'Pista de prueba'}],trackSource:'https://musicbrainz.org/release/'+releaseId,trackEdition:{releaseId,title:existing.title,date:'1971',dataset:{source:'https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261222-001001/release.tar.xz',mode:'prefix',sha256:'a'.repeat(64)}}};
  render(<TrackList album={album}/>);
  expect(screen.getByRole('link',{name:'MusicBrainz (datos descargados) ↗'})).toHaveAttribute('href',album.trackSource);
  expect(screen.getByRole('link',{name:'Buscar Pista de prueba en Spotify'})).toBeVisible();
 });
 it('muestra discos, número y duración de pistas; usa el crédito de cada canción',()=>{
  const album:Album={...existing,tracks:[{position:1,disc:1,number:'A1',title:'Día & noche',durationMs:185000,artistCredit:'Artista invitado'},{position:1,disc:2,title:'Otra'}],trackSource:'https://musicbrainz.org/release/00000000-0000-0000-0000-000000000001',trackEdition:{releaseId:'00000000-0000-0000-0000-000000000001',title:existing.title,date:'1971'}};
  render(<TrackList album={album}/>);
  expect(screen.getByText('Disco 1')).toBeVisible();expect(screen.getByText('Disco 2')).toBeVisible();expect(screen.getByText('A1')).toBeVisible();expect(screen.getByText('3:05')).toBeVisible();
  const link=screen.getByRole('link',{name:'Buscar Día & noche en YouTube Music'});
  expect(link.getAttribute('href')).toBe('https://music.youtube.com/search?q=Artista%20invitado%20D%C3%ADa%20%26%20noche');
  expect(screen.getByText(/Edición 1971/)).toBeVisible();
 });
 it('no inventa canciones si no hay datos',()=>{
  render(<TrackList album={{...existing,tracks:[]}}/>);expect(screen.getByText('Lista de canciones todavía no documentada.')).toBeVisible();expect(screen.getByRole('link',{name:/Consultar ediciones/})).toBeVisible();
 });
});
