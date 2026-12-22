import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const dir=resolve('dist');
const read=p=>readFileSync(p,'utf8');
let html=read(resolve(dir,'index.html'));
const escapeClosing=(s,tag)=>s.replace(new RegExp('</'+tag,'gi'),'<\\/'+tag);
const data=Object.fromEntries(['catalog','map','covers'].map(key=>[key,JSON.parse(read(resolve('public/data',key+'.json')))]));
const markup='<script type="application/json" id="cartofonia-data">'+JSON.stringify(data).replace(/</g,'\\u003c')+'</script>';
let jsCount=0, cssCount=0;
html=html.replace(/<script\b([^>]*?)src="([^"]+)"([^>]*)><\/script>/g,(_m,_before,src)=>{
 jsCount++;
 const js=read(resolve(dir,src));
 return markup+'<script type="module">'+escapeClosing(js,'script')+'</script>';
});
html=html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,(_m,src)=>{
 cssCount++;
 const path=resolve(dir,src);
 const css=read(path).replace(/url\(["']?([^"')]+)["']?\)/g,(m,url)=>{
  if(url.startsWith('data:')||url.startsWith('http'))return m;
  const font=readFileSync(resolve(dirname(path),url));
  return 'url(data:font/ttf;base64,'+font.toString('base64')+')';
 });
 return '<style>'+escapeClosing(css,'style')+'</style>';
});
if(jsCount!==1||cssCount!==1)throw Error('No se pudo localizar el bundle único de aplicación.');
html=html.replace(/<link\b[^>]*rel="icon"[^>]*>/g,'');
const fontLicenses=['DMMono-OFL.txt','DMSans-OFL.txt','Fraunces-OFL.txt'].map(file=>read(resolve(dir,'fonts',file))).join('\n\n');
html=html.replace('</html>','<!-- Font licenses:\n'+fontLicenses.replace(/-->/g,'-- >')+'\n-->\n</html>');
writeFileSync(resolve('Cartofonia-MVP-v0.6.10.html'),html);
console.log('HTML autónomo creado.');
