import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRelease,bestRelease,coverRelease} from '../scripts/import-tracklists.mjs';
const group='705e96ab-3515-37d1-b3ce-629edc53ee16',releaseId='10e5fa65-93e5-4ae7-822e-ae99a807ed74';
const release={id:releaseId,title:'Álbum',date:'1967',status:'Official',country:'CL','release-group':{id:group},media:[{position:2,'track-count':1,tracks:[{position:1,number:'B1',title:'Otra',length:123000}]},{position:1,'track-count':1,tracks:[{position:1,number:'A1',title:'Tema','artist-credit':[{name:'Artista A',joinphrase:' & '},{name:'Artista B',joinphrase:''}]}]}]};
test('normaliza ediciones y conserva discos, títulos, créditos, orden y duración',()=>{
 const entry=normalizeRelease(release,group,'Artista');
 assert.equal(entry.trackEdition.releaseId,releaseId);
 assert.deepEqual(entry.tracks,[{position:1,disc:1,number:'A1',title:'Tema',artistCredit:'Artista A & Artista B'},{position:1,disc:2,number:'B1',title:'Otra',artistCredit:'Artista',durationMs:123000}]);
 assert.equal(entry.trackSource,'https://musicbrainz.org/release/'+releaseId);
});
test('rechaza grupo ajeno, bootleg y pista incompleta',()=>{
 assert.equal(normalizeRelease(release,'11111111-1111-1111-1111-111111111111','Artista'),null);
 assert.equal(normalizeRelease({...release,status:'Bootleg'},group,'Artista'),null);
 assert.equal(normalizeRelease({...release,media:[{position:1,'track-count':2,tracks:[{position:1,title:'Tema'}]}]},group,'Artista'),null);
});
test('elige edición oficial anterior entre las candidatas completas',()=>{
 const earlier={...release,id:'12345678-1234-1234-1234-123456789abc',date:'1960'};
 assert.equal(bestRelease([release,earlier],group,'Artista').trackEdition.releaseId,earlier.id);
});
test('solo acepta URLs de edición de Cover Art Archive válidas',()=>{
 assert.equal(coverRelease('https://coverartarchive.org/release/'+releaseId+'/front-250'),releaseId);
 assert.equal(coverRelease('https://example.com/release/'+releaseId+'/front-250'),null);
});
