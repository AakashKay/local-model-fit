const fs = require('node:fs');
const read = p => fs.readFileSync('src/' + p,'utf8').replace(/\r\n/g,'\n');
const embed = p => fs.readFileSync('src/assets/' + p).toString('base64');
const marks = Object.fromEntries(['qwen','meta','microsoft','mistral','deepseek'].map(k=>[k,'data:image/svg+xml;base64,'+embed('marks/'+k+'.svg')]));
const icons = JSON.parse(read('icons.json'));
const symbols = Object.entries(icons).map(([id,markup])=>'<symbol id="i-'+id+'" viewBox="0 0 24 24">'+markup+'</symbol>').join('\n');
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const css = read('style.css').replace('INTER_DATA',embed('inter.woff2'));
const script = read('calculator.js').replace('/*CATALOG*/',JSON.stringify(JSON.parse(read('catalog.json'))))
  + '\nif(typeof document !== "undefined"){\nconst marks = '+JSON.stringify(marks)+';\n'+read('ui.js')+'\n}';
const licenses=['inter-license.txt','marks/LICENSE.txt','marks/SOURCES.txt'].map(file=>read('assets/'+file)).join('\n');
const html = read('page.html').replace('<!--SYMBOLS-->',symbols)
  .replace(/\{i:([a-z]+)\}/g,(_,name)=>{if(!icons[name])throw Error(name);return icon(name)})
  .replace('PROCESSOR_DATA',embed('processor.webp'))
  .replace('/*CSS*/',()=>css).replace('/*JS*/',()=>script)
  .replace('<!--LICENSES-->','<!--\n'+licenses+'\n-->');
new Function(script);
fs.writeFileSync('index.html', html);
console.log('Built standalone planner ('+Math.round(Buffer.byteLength(html)/1024)+' KiB).');
