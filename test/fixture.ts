import catalog from '../public/data/catalog.json';
import map from '../public/data/map.json';
import covers from '../public/data/covers.json';
import {validateCatalog,validateGeography,coverRefs,type Dataset} from '../src/data/catalog';
import {makeModel} from '../src/domain/exploration';
export const data:Dataset={catalog:validateCatalog(catalog as Dataset['catalog']),map:validateGeography(map as Dataset['map']),covers:coverRefs(covers)};
export const model=makeModel(data);
