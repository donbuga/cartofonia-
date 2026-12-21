import {describe,it,expect} from 'vitest';
import {data,model} from './fixture';
import {coverage,countriesOf,discover,eligibleAlbums,showcase,type Catalog} from '../src/domain/engine';
import {blankSelection,initialState,parseQuery,reducer,serializeQuery,toFilters} from '../src/domain/exploration';
import {coverRefs,validateCatalog} from '../src/data/catalog';
const c=data.catalog;
describe('Catálogo real y reglas de descubrimiento',()=>{
 it('conserva la cobertura auditada',()=>{
  const stats=coverage(c); const minimum={albums:226,artists:54,albumCountry:217,genres:172,language:9,instrumentalConfirmed:5,exactAlbumLinks:2};
  for(const key of Object.keys(minimum) as (keyof typeof minimum)[])expect(stats[key]).toBeGreaterThanOrEqual(minimum[key]);
 });
 it('Chile contiene solo artistas chilenos confirmados',()=>{
  const rows=eligibleAlbums(c,{countries:['CL']});
  expect(rows.length).toBeGreaterThanOrEqual(56);for(const row of rows)expect(countriesOf(row,model.artists)).toEqual(['CL']);
 });
 it('los álbumes nuevos tienen origen estricto y edición oficial documentada',()=>{
  for(const a of c.albums.filter(a=>a.acquisition)){
   expect(a.acquisition?.officialReleaseSource).toMatch(/^https:\/\/musicbrainz.org\/release\//);
   const cs=countriesOf(a,model.artists)!;expect(cs).toHaveLength(1);
   expect(eligibleAlbums(c,{countries:cs}).some(v=>v.id===a.id)).toBe(true);
   expect(eligibleAlbums(c,{countries:[cs[0]==='CL'?'BR':'CL']}).some(v=>v.id===a.id)).toBe(false);
  }
 });
 it('combina Brasil e instrumental sin inferencias',()=>{
  const rows=eligibleAlbums(c,{countries:['BR'],languages:['instrumental']});
  expect(rows).toHaveLength(3);for(const row of rows){expect(countriesOf(row,model.artists)).toEqual(['BR']);expect(row.instrumental).toBe('confirmed');}
  const result=discover(c,{countries:['BR'],languages:['instrumental'],mode:'artists'});
  expect(result.total).toBe(1);
  if(result.mode==='artists')expect(result.items[0].artist.name).toContain('Baden Powell');
 });
 it('no relaja criterios de idioma y origen',()=>{
  expect(eligibleAlbums(c,{languages:['tmh']})).toHaveLength(4);
  expect(eligibleAlbums(c,{countries:['ML'],languages:['tmh']})).toHaveLength(0);
  expect(eligibleAlbums(c,{countries:['AQ']})).toHaveLength(0);
 });
 it('acepta varios países y no permite créditos ajenos',()=>{
  const rows=eligibleAlbums(c,{countries:['CL','BR']});
  expect(rows.length).toBeGreaterThan(56);
  for(const row of rows)expect(countriesOf(row,model.artists)?.every(v=>['CL','BR'].includes(v))).toBe(true);
 });
 it('mantiene un orden sembrado estable y páginas sin solapamiento',()=>{
  const a=discover(c,{seed:'test',limit:18}),b=discover(c,{seed:'test',limit:18,offset:18});
  expect(a).toEqual(discover(c,{seed:'test',limit:18}));
  if(a.mode==='albums'&&b.mode==='albums')expect(a.items.some(x=>b.items.some(y=>x.id===y.id))).toBe(false);
  expect(discover(c,{seed:'other',limit:18})).not.toEqual(a);
 });
 it('las vitrinas enlazan a filtros reales',()=>{
  const routes=showcase(c,'test');
  expect(routes).toHaveLength(4);
  for(const r of routes){expect(r.total).toBe(r.filters?eligibleAlbums(c,r.filters).length:0);expect(r.available).toBe(r.total>0);}
 });
 it('rechaza origen sin evidencia y descarta URLs de portada ajenas',()=>{
  const bad=structuredClone(c) as Catalog;const a=bad.artists.find(a=>a.originStatus==='confirmed')!;
  a.originSources=[];expect(()=>validateCatalog(bad)).toThrow(/Origen confirmado/);
  expect(coverRefs({[c.albums[0].id]:'https://evil.example/image'})).toEqual({});
 });
});
describe('Estado de exploración',()=>{
 it('serializa filtros, modo y orden',()=>{
  const s=parseQuery('?pais=CL&pais=BR&decada=1970&idioma=instrumental&modo=artists&orden=year&pais=ZZ',model,'x');
  expect(s.selection.countries).toEqual(['CL','BR']);expect(toFilters(s).decades).toEqual([1970]);
  expect(parseQuery(serializeQuery(s),model,'x')).toEqual(s);
 });
 it('restablece paginación al cambiar filtros, conserva modo/orden al limpiar',()=>{
  let s=initialState(blankSelection(),'artists','alpha','seed');
  s=reducer(s,{type:'page',offset:18});s=reducer(s,{type:'toggle',key:'countries',value:'CL'});
  expect(s.offset).toBe(0);expect(s.selection.countries).toEqual(['CL']);
  s=reducer(s,{type:'clear'});expect(s.selection).toEqual(blankSelection());expect(s.mode).toBe('artists');expect(s.sort).toBe('alpha');
 });
});
