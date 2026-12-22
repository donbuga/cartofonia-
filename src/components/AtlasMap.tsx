import {useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import type {Model} from '../domain/exploration';
type View={zoom:number;x:number;y:number};
const initial={zoom:1,x:0,y:0};
const offsets:Record<string,[number,number,'start'|'end']>={CL:[-14,-10,'end'],AR:[16,14,'start'],PE:[-11,-8,'end'],BR:[12,4,'start'],DE:[9,-7,'start'],ML:[-12,-8,'end'],NG:[9,13,'start'],ET:[11,-7,'start'],JP:[10,-7,'start']};
const clamp=(v:View):View=>({...v,x:Math.min(0,Math.max((1-v.zoom)*1000,v.x)),y:Math.min(0,Math.max((1-v.zoom)*465,v.y))});
interface Props{model:Model;selected:string[];resultLabel:string;onCountry:(code:string)=>void;onClear:()=>void;onList:()=>void;onResults:()=>void}
export function AtlasMap({model,selected,resultLabel,onCountry,onClear,onList,onResults}:Props){
 const [view,setView]=useState<View>(initial);const [hint,setHint]=useState<string|null>(null);
 const dragging=useRef<{clientX:number;clientY:number;x:number;y:number;zoom:number;ratio:number;pid:number;moved:boolean}|null>(null);
 const suppressUntil=useRef(0);const svg=useRef<SVGSVGElement>(null);
 function zoomTo(next:number){setView(v=>{const z=Math.min(4,Math.max(1,next));if(z===1)return initial;const scale=z/v.zoom;return clamp({zoom:z,x:500-(500-v.x)*scale,y:232.5-(232.5-v.y)*scale});});}
 function click(code:string){if(Date.now()>=suppressUntil.current)onCountry(code);}
 const countryHint=(name:string,code:string)=>{const n=model.countryCounts.get(code)??0;return name+' · '+(n?n+(n===1?' álbum':' álbumes'):'Sin catálogo aún');};
 function keyboard(e:React.KeyboardEvent,code:string){if(e.key==='Enter'||e.key===' '){e.preventDefault();onCountry(code);}}
 function pointerDown(e:ReactPointerEvent<SVGSVGElement>){if(view.zoom<=1||e.button!==0)return;dragging.current={clientX:e.clientX,clientY:e.clientY,x:view.x,y:view.y,zoom:view.zoom,ratio:(()=>{const m=svg.current?.getScreenCTM?.();const scale=m?Math.hypot(m.a,m.b):0;return scale?1/scale:1000/(svg.current?.getBoundingClientRect().width||1000);})(),pid:e.pointerId,moved:false};}
 function pointerMove(e:ReactPointerEvent<SVGSVGElement>){const d=dragging.current;if(!d||e.pointerId!==d.pid)return;const dx=e.clientX-d.clientX,dy=e.clientY-d.clientY;if(Math.abs(dx)+Math.abs(dy)>4)d.moved=true;if(d.moved){setView(clamp({zoom:d.zoom,x:d.x+dx*d.ratio,y:d.y+dy*d.ratio}));}}
 function pointerEnd(){if(dragging.current?.moved)suppressUntil.current=Date.now()+80;dragging.current=null;}
 return <div className="map-panel">
  <div className="panel-heading"><div><h2>Elige un lugar</h2><p>Selecciona uno o más países en el mapa.</p></div><button className="outline compact" onClick={onList}>Lista de países <span className="caret" aria-hidden="true">⌄</span></button></div>
  <div className={'map-wrap'+(view.zoom>1?' zoomed':'')}>
   <svg ref={svg} id="world" viewBox="0 0 1000 465" role="group" aria-label="Mapa mundial interactivo" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onPointerLeave={pointerEnd}>
    <g id="map-view" transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
     <g className="graticule" aria-hidden="true">{model.map.graticule.map((d,i)=><path key={i} d={d}/>)}</g>
     <g>{model.map.countries.map(c=>{
      const hasData=!!model.countryCounts.get(c.code),active=selected.includes(c.code);
      return <path key={c.code} d={c.path} data-code={c.code} className={`country${hasData?' has-data':''}${active?' selected':''}`} fillRule="evenodd" role={hasData?undefined:'button'} aria-label={hasData?undefined:c.name} aria-pressed={hasData?undefined:active} aria-hidden={hasData?true:undefined} tabIndex={hasData?undefined:-1} onClick={()=>click(c.code)} onPointerEnter={()=>setHint(countryHint(c.name,c.code))} onPointerLeave={()=>setHint(null)} onKeyDown={e=>keyboard(e,c.code)}><title>{countryHint(c.name,c.code)}</title></path>;
     })}</g>
     <g>{model.map.countries.filter(c=>model.countryCounts.get(c.code)).map(c=>{
      const [dx,dy,alignment]=offsets[c.code]??[9,-8,'start'];
      return <g key={c.code} className={'marker'+(selected.includes(c.code)?' selected':'')} data-code={c.code} transform={`translate(${c.anchor[0]} ${c.anchor[1]})`} onClick={()=>click(c.code)} onPointerEnter={()=>setHint(countryHint(c.name,c.code))} onPointerLeave={()=>setHint(null)}><circle className="marker-target" r="9" role="button" aria-label={c.name} aria-pressed={selected.includes(c.code)} tabIndex={0} onKeyDown={e=>keyboard(e,c.code)}><title>{countryHint(c.name,c.code)}</title></circle><circle className="marker-dot" r="5.5" aria-hidden="true"/><text aria-hidden="true" x={dx} y={dy} textAnchor={alignment}>{c.name}</text></g>;
     })}</g>
    </g>
   </svg>
   <div className="map-controls" aria-label="Zoom del mapa"><button aria-label="Acercar" disabled={view.zoom>=4} onClick={()=>zoomTo(view.zoom*1.45)}>+</button><button aria-label="Alejar" disabled={view.zoom<=1} onClick={()=>zoomTo(view.zoom/1.45)}>−</button><button aria-label="Restablecer mapa" onClick={()=>setView(initial)}>⟲</button></div>
   {hint&&<div className="map-hint">{hint}</div>}<span className="map-credit">Natural Earth</span>
  </div>
  <div className="map-footer"><div className="legend"><span><i className="swatch available"/> Con catálogo</span><span><i className="swatch no-data"/> Sin catálogo</span><span><i className="swatch chosen"/> Seleccionado</span></div>
   {selected.length>0&&<div className="map-actions"><span aria-live="polite">{resultLabel}</span><button className="text-button map-clear" onClick={onClear}>Limpiar países</button><button className="text-button" id="map-scroll" onClick={onResults}>Ver resultados</button></div>}
  </div>
 </div>;
}
