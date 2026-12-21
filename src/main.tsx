import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {validateCatalog,validateGeography,coverRefs,type Dataset} from './data/catalog';
import './style.css';
const bundled=document.getElementById('cartofonia-data');
let initialData:Dataset|undefined;
if(bundled){
 const data=JSON.parse(bundled.textContent??'') as Dataset;
 initialData={catalog:validateCatalog(data.catalog),map:validateGeography(data.map),covers:coverRefs(data.covers)};
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App initialData={initialData}/></React.StrictMode>);
