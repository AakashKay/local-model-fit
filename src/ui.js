
const $ = id => document.getElementById(id);
const icon = key => `<svg class="icon" aria-hidden="true"><use href="#i-${key}"/></svg>`;
const n = (x,d=1) => x.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d});
const num = x => x.toLocaleString('en-US',{maximumFractionDigits:3});
const size = x => (x>0 && x<.05 ? '&lt;0.1' : n(x))+' GiB';
const cap = m => m.c%1024===0?m.c/1024+'K':num(m.c);
const external = (url,text)=>`<a target="_blank" rel="noreferrer noopener" href="${url}">${text}</a>`;
const providers = {Qwen:['qwen','Alibaba'],microsoft:['microsoft','Microsoft'],'deepseek-ai':['deepseek','DeepSeek'],'meta-llama':['meta','Meta'],mistralai:['mistral','Mistral AI']};
const provider = m => m.repo ? providers[m.repo.split('/')[0]] : ['custom','Custom model'];
function logo(m){
 const [key]=provider(m);
 return `<span class="mark ${key}">${m.repo?'<img alt="" width="26" height="26" src="'+marks[key]+'">':icon('layers')}</span>`;
}
const presets = {
 cpu:['cpu',8,0,3,0],gpu8:['dedicated',16,8,4,1],gpu12:['dedicated',32,12,6,1],
 gpu16:['dedicated',32,16,6,1.5],gpu24:['dedicated',64,24,8,2],unified:['unified',32,0,7,0]
};
const defaultModel=String(catalog.findIndex(m=>m.n==='Qwen3 8B'));
const options = catalog.map((m,i)=>`<option value="${i}">${m.n}</option>`).join('');
$('model').innerHTML=options+'<option value="custom">Custom model</option>';
$('model').value=defaultModel;
let mode='system', sort='fit', direction=1, shown=[], compareIds=[], priorScroll=null, returnIndex=null;
const arch = ()=>$('form').elements.namedItem('hardware').value;
const hardwareKeys=['ram','vram','osreserve','gpureserve'];
function invalid(id,message){
 const e=new Error(message);e.field=id;throw e;
}
function value(id,optional=false){
 const el=$(id);
 if(optional&&!el.value&&!el.validity.badInput)return null;
 if(!el.value||!el.validity.valid){
  const name=document.querySelector('label[for="'+id+'"]').firstChild.textContent.trim();
  invalid(id,'For '+name+', enter '+(el.step==='any'?'a number':'a whole number')+' between '+el.min+' and '+num(+el.max)+'.');
 }
 return Number(el.value);
}
function hardware(){
 const type=arch(),ram=value('ram'),os=value('osreserve'),vram=type==='dedicated'?value('vram'):0,gpu=type==='dedicated'?value('gpureserve'):0;
 if(os>=ram)invalid('osreserve','Reserve less than '+ram+' GiB for the OS and apps, or increase installed memory.');
 if(gpu>vram)invalid('gpureserve','GPU reserve cannot exceed the installed '+vram+' GiB of VRAM.');
 return {type,ram,os,vram,gpu,disk:value('disk',true)};
}
function settings(){
 return {q:$('quant').value,ctx:+$('context').value,kv:+$('kv').value,parallel:value('parallel'),margin:+$('margin').value};
}
function model(){
 if($('model').value!=='custom')return catalog[+$('model').value];
 return {n:'Custom model',p:value('customParams'),l:value('customLayers'),h:value('customHeads'),d:value('customDim'),c:value('customContext'),desc:'Full-attention transformer'};
}
function verdict(e,hw){
 const a=assess(e,hw);
 const [raw,disk]=a.label.split(' · disk');
 const labels={
  'GPU memory fit':'GPU fit','CPU memory fit':'CPU fit','Unified memory fit':'Unified fit',
  'GPU fit may be tight':'Tight on GPU','CPU fit may be tight':'Tight on CPU','Unified fit may be tight':'Tight fit',
  'RAM fit · CPU/offload':'CPU fallback','Memory shortfall':'Too large','Host RAM too tight':'Low host RAM',
  'Insufficient storage':'Low storage','Split offload unverified':'Split uncertain','Context exceeds cap':'Context too long'
 };
 const text=labels[raw]+(disk?' · low disk':'');
 const kind=!a.pass?(raw.startsWith('Split')?'unknown':'bad'):(a.kind==='tight'&&raw.startsWith('RAM')&&!disk?'fallback':a.kind);
 return {...a,text,kind,rank:['good','tight','fallback','unknown','bad'].indexOf(kind)};
}
function badge(a){
 const sym={good:'check',bad:'bad',tight:'tight',fallback:'chip',unknown:'help'}[a.kind];
 return `<span class="badge ${a.kind}" title="${a.label}">${icon(sym)}${a.text}</span>`;
}
function summary(hw,rows){
 const count=rows.filter(r=>r.a.pass).length, total=rows.length;
 const ring=`<svg viewBox="0 0 60 60" class="ring" aria-hidden="true">
 <circle cx="30" cy="30" r="25" fill="none" stroke="var(--track)" stroke-width="6"/>
 <circle cx="30" cy="30" r="25" fill="none" stroke="var(--meter)" stroke-width="6" pathLength="100" stroke-dasharray="${count/total*100} 100" transform="rotate(-90 30 30)" ${count?'stroke-linecap="round"':''}/>
 <use href="#i-layers" x="18" y="18" width="24" height="24" stroke="var(--accent)" stroke-linejoin="round" fill="none" stroke-width="1.8"/></svg>`;
 function gauge(label,kind,available,installed){
  const pct=installed?available/installed*100:0;
  return `<div class="gauge ${kind}"><div class="metricLabel">${icon(kind)}${label}</div>
   <div class="metricValue">${num(available)} <small>/ ${num(installed)} GiB</small></div>
   <div class="ticks" aria-hidden="true"><div style="width:${pct}%"></div></div></div>`;
 }
 $('sysSummary').innerHTML=`<div class="matches">${ring}<div><button class="metricLabel meterInfo" data-fitinfo aria-label="How models that fit are counted">Models that fit ${icon("info")}</button><div class="metricValue">${count} <small>of ${total}</small></div></div></div>`
  +gauge(hw.type==='unified'?'Unified memory':'Available RAM','ram',hw.ram-hw.os,hw.ram)
  +(hw.type==='dedicated'?gauge('Available VRAM','gpu',hw.vram-hw.gpu,hw.vram):`<div class="gauge"><div class="metricLabel">${icon('check')}Best fits</div><div class="metricValue">${rows.filter(r=>r.a.kind==='good').length} <small>of ${total}</small></div></div>`);
 return count;
}
function catalogResults(s){
 const hw=hardware(), rows=catalog.map((m,i)=>{
  const e=estimate(m,s);return {i,m,e,a:verdict(e,hw)};
 });
 const total=summary(hw,rows);
 const normalize=x=>x.toLowerCase().replace(/[^a-z0-9]+/g,'');
 const query=normalize($('search').value),filter=$('filter').value;
 shown=rows.filter(({m,a})=>{
  if(query&&!normalize(m.n+' '+provider(m)[1]+' '+m.repo+' '+m.desc).includes(query))return false;
  return filter==='all'||(filter==='pass'&&a.pass)||(filter==='no'&&!a.pass)||a.kind===filter;
 });
 const order=(a,b)=>a.a.rank-b.a.rank||(a.a.pass?b.m.p-a.m.p:a.e.high-b.e.high);
 const sorter={name:(a,b)=>a.m.n.localeCompare(b.m.n,'en',{numeric:true}),context:(a,b)=>a.m.c-b.m.c,memory:(a,b)=>a.e.high-b.e.high,fit:order};
 shown.sort((a,b)=>direction*sorter[sort](a,b)||order(a,b));
 document.querySelectorAll('[data-sort]').forEach(el=>{
  const active=el.dataset.sort===sort;
  el.parentElement.setAttribute('aria-sort',active?(direction===1?'ascending':'descending'):'none');
  el.querySelector('use').setAttribute('href',active?'#i-down':'#i-sort');
 });
 $('rows').innerHTML=shown.map(({i,m,e,a})=>`<tr data-row="${i}">
  <td><button class="modelLink" data-open="${i}" aria-label="View ${m.n} requirements">${logo(m)}
   <span class="modelName">${m.n}<small>${provider(m)[1]}<span class="smallCap"> · ${cap(m)} context</span></small></span></button></td>
  <td>${cap(m)}</td><td>${n(e.low)}–${n(e.high)} <span>GiB</span></td><td>${badge(a)}</td><td class="last">${icon('right')}</td>
 </tr>`).join('');
 const empty=$('noResults');
 empty.hidden=shown.length>0;
 if(!shown.length)empty.innerHTML=icon('search')+'<h3>No matching models</h3><p>'+(query?'Try another model or provider name.':'Try a shorter context window or change the fit filter.')+'</p><button class="outline" data-clear>Clear filters</button>';
 $('count').textContent=`Showing ${shown.length} of ${rows.length} models`;
 $('announce').textContent=`${total} of ${rows.length} models may fit. ${shown.length} result${shown.length===1?'':'s'} shown.`;
}
function fitExplanation(e,hw,a){
 const ram=hw.ram-hw.os,vram=hw.vram-hw.gpu;
 if(!e.contextOK)return 'Reduce the context window to a supported length. These estimates are hypothetical until then.';
 if(a.label==='Insufficient storage')return `The weights alone need ${n(e.weights*GiB/1e9)} GB. Free up storage or use a smaller file before checking memory fit.`;
 if(a.label==='Host RAM too tight')return 'Free up at least 2 GiB of host RAM for the GPU runtime.';
 const disk=hw.disk!==null&&hw.disk<e.disk?' Free storage is below the recommended budget.':'';
 const gap=x=>size(Math.max(0,e.high-x));
 if(hw.type!=='dedicated')return (ram>=e.high?`Your ${hw.type==='cpu'?'RAM':'unified memory'} covers the planning budget with ${size(ram-e.high)} left.`:`You need ${gap(ram)} more usable memory for the planning budget.${a.pass?' The lean estimate fits.':''}`)+disk;
 if(vram>=e.high)return `The planning budget fits in GPU memory with ${size(vram-e.high)} left.`+disk;
 const gpu=`You need ${gap(vram)} more usable VRAM for the full GPU budget. `;
 return gpu+(ram>=e.high?'Your system RAM covers the budget for slower CPU inference.':ram>=e.low?'Only the lean estimate fits in system RAM.':`The CPU budget needs ${gap(ram)} more RAM. ${a.kind==='unknown'?'A split across RAM and VRAM needs a runtime test.':''}`)+disk;
}
function hardwareText(hw){
 return hw.type==='dedicated'?`${hw.ram} GiB RAM · ${hw.vram} GiB VRAM`:`${hw.ram} GiB ${hw.type==='unified'?'unified':'RAM · CPU only'}`;
}
function plan(s){
 const m=model(),actual=value('actualFile',true),e=estimate(m,s,actual);
 let hw;
 try{hw=hardware()}catch(error){if(!error.field)throw error}
 const a=hw&&verdict(e,hw);
 const g=x=>tier(x,[4,6,8,10,12,16,20,24,32,40,48,64,80,96]);
 const r=x=>tier(x,[8,12,16,24,32,48,64,96,128,192,256]);
 const parts=[['Weights',e.weights,'weights'],['KV cache',e.kv,'cache'],['Runtime',e.runtimeHigh,'runtime'],['Headroom',e.headroom,'headroom']];
 const tweaks=[];
 function add(text,id,val,mods){
  const next=estimate(m,{...s,...mods},actual);
  tweaks.push(`<div class="tweak"><div><b>${text}</b><small>${size(next.high)} total · saves ${size(e.high-next.high)}</small></div><button class="outline" data-set="${id}" data-value="${val}" aria-label="Apply change: ${text}">Apply</button></div>`);
 }
 const shorter=[131072,65536,32768,16384,8192,4096,2048].find(x=>x<s.ctx&&x<=m.c);
 if(shorter)add('Use '+num(shorter)+' tokens','context',shorter,{ctx:shorter});
 if(s.q!=='q4'&&actual===null)add('Switch to Q4_K_M','quant','q4',{q:'q4'});
 if(s.kv>1.07)add('Use Q8 cache if supported','kv',1.07,{kv:1.07});
 if(s.parallel>1)add('Run one session','parallel',1,{parallel:1});
 const stats=[['Lean estimate',size(e.low)],['Planning budget',size(e.high)],['Storage target',n(e.disk)+' GB']];
 const os=hw?.os??4,gpu=hw?.type==='dedicated'?hw.gpu:1;
 $('modelResults').innerHTML=`${priorScroll!==null?`<div class="backBar"><button class="link" data-list>${icon("grid")}Back to results</button></div>`:""}<div class="panel pad plan">
  <div class="heading modelTop"><div class="modelHead">${logo(m)}<div><h2 tabindex="-1" id="targetTitle">${m.n}</h2><small>${num(m.p)}B parameters · ${cap(m)} context limit</small></div></div>${a?badge(a):''}</div>
  <p>${m.desc}.</p>
  ${!e.contextOK?'<p class="warning">The selected context exceeds this model’s limit of '+num(m.c)+' tokens. Estimates below assume hypothetical support.</p>':''}
  <div class="budget">${stats.map(([label,x])=>`<div><small>${label}</small><strong>${x}</strong></div>`).join('')}</div>
  <div class="note"><div class="heading"><b>${hw?hardwareText(hw):'Hardware unavailable'}</b><button class="link" data-back>Edit hardware</button></div><p>${hw?fitExplanation(e,hw,a):'Correct the hardware settings to check this model against your machine.'}</p></div>
  <h3>Memory breakdown</h3>
  <div class="bar" aria-hidden="true">${parts.map(([,v,key])=>`<span class="${key}" style="width:${v/e.high*100}%"></span>`).join('')}</div>
  <div class="parts">${parts.map(([label,v,key])=>`<div><small><i class="${key}"></i>${label}</small><b>${size(v)}</b></div>`).join('')}</div>
  <div id="source">${actual!==null?'Using your file size for weights.':'Using estimated weights.'} ${m.repo?external(hf+m.repo,'Model card')+' · '+external(m.config||hf+m.repo+'/blob/main/config.json','Architecture'):''}</div>
 </div>
 <div class="panel pad plan">
  <h2>${icon('chip')}Hardware targets</h2>
  <p>Choose one memory setup. Each row includes the reserve and rounds up to a hardware capacity.</p>
  <table class="targets"><thead><tr><th>Setup</th><th>Lean</th><th>With headroom</th></tr></thead>
  <tbody>${[['Dedicated GPU',g,gpu],['Unified memory',r,os],['CPU only',r,os]].map(([name,round,reserve])=>`<tr><td>${name}</td><td>${round(e.low+reserve)} GiB</td><td>${round(e.high+reserve)} GiB</td></tr>`).join('')}</tbody></table>
  <p class="hint">Includes ${gpu} GiB for the display or ${os} GiB for the OS and apps. For a dedicated GPU, allow ${r(Math.max(8,os+e.weights))} GiB of host RAM for a full copy of the weights and the OS.</p>
 </div>
 <div class="panel pad plan">
  <h2>${icon('sliders')}Before you upgrade</h2>
  <p>See how one change affects the planning budget. Test speed and quality on your workload before buying hardware.</p>
  ${tweaks.join('')||'<p class="hint">Already using lean settings. Try a smaller model to reduce memory use.</p>'}
 </div>`;
 $('announce').textContent=m.n+' needs '+n(e.high)+' GiB with headroom. '+(a?a.text:'');
}

const mobile=window.matchMedia('(max-width: 800px)');
function expand(on){
 $('edit').setAttribute('aria-expanded',String(on));
 $('edit').querySelector('.editLabel').textContent=on?'Close':'Edit';
}
function scrollResults(){
 if($('planner').getBoundingClientRect().top<0||mobile.matches)$('planner').scrollIntoView({block:'start'});
}
function render(){
 const system=mode==='system',dedicated=arch()==='dedicated';
 $('vramField').hidden=$('gpureserveField').hidden=!dedicated;
 $('ramLabel').textContent=arch()==='unified'?'Unified memory':'System RAM';
 $('customFields').hidden=$('model').value!=='custom';
 $('hardwareFields').hidden=!system;$('modelFields').hidden=system;
 $('quant').disabled=!system&&!!$('actualFile').value;
 $('systemResults').hidden=!system;$('modelResults').hidden=system;
 $('validation').hidden=true;
 $('mobileTitle').textContent=system?'Your hardware':$('model').selectedOptions[0].text;
 $('mobileSub').textContent=$('quant').disabled?'File size override':$('quant').selectedOptions[0].text.split(' ·')[0]+' · '+num(+$('context').value)+' tokens';
 document.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
 try{
  const s=settings();
  if(system){
   catalogResults(s);
   $('mobileSub').textContent=hardwareText(hardware())+' · '+$('context').value/1024+'K';
  }else plan(s);
 }catch(err){
  if(!err.field)throw err;
  $(err.field).setAttribute('aria-invalid','true');
  const details=$(err.field).closest('details');
  if(details)details.open=true;
  $('validation').innerHTML=icon('tight')+'<div><h3>Check your settings</h3><p>'+err.message+'</p><button class="link" data-fix="'+err.field+'">Edit value</button></div>';
  $('validation').hidden=false;
  $('systemResults').hidden=$('modelResults').hidden=true;
 }
}
function setMode(next,fromRow=false){
 const system=next==='system';
 const restore=system&&mode==='model'&&priorScroll!==null;
 mode=next;
 $('systemMode').setAttribute('aria-pressed',String(system));
 $('modelMode').setAttribute('aria-pressed',String(!system));
 $('settingsTitle').innerHTML=system?icon('chip')+'Your hardware':icon('layers')+'Target model';
 expand(!system&&!fromRow&&mobile.matches);
 render();
 if(restore){
  window.scrollTo(0,priorScroll);
  document.querySelector('[data-open="'+returnIndex+'"]')?.focus({preventScroll:true});
  priorScroll=returnIndex=null;
 }else if(fromRow){
  scrollResults();
  $('targetTitle')?.focus({preventScroll:true});
 }
}
function inspect(i){
 priorScroll=window.scrollY;returnIndex=i;
 if($('dialog').open)$('dialog').close();
 $('model').value=String(i);$('actualFile').value='';
 setMode('model',true);
}
function preset(key){
 if(!presets[key])return;
 const [type,...values]=presets[key];
 $('form').elements.namedItem('hardware').value=type;
 hardwareKeys.forEach((id,i)=>$(id).value=values[i]);
}
function clearFilters(){
 $('search').value='';$('filter').value='all';
}
$('systemMode').onclick=()=>setMode('system');
$('modelMode').onclick=()=>setMode('model');
$('form').onsubmit=e=>e.preventDefault();
$('form').oninput=e=>{
 const el=e.target;
 if(el.id==='preset')preset(el.value);
 else if(el.id==='model')$('actualFile').value='';
 else if(el.name==='hardware'||hardwareKeys.includes(el.id)){
  $('preset').value='custom';
  if(el.name==='hardware'&&arch()==='dedicated'&&!+$('vram').value){$('vram').value=8;$('gpureserve').value=1}
 }
 render();
};
$('form').onclick=e=>{
 const step=e.target.closest('[data-step]');
 if(!step)return;
 const el=step.closest('.stepper').querySelector('input');
 const choices=el.id==='ram'?[1,2,4,6,8,12,16,18,24,32,36,48,64,96,128,192,256,384,512,768,1024,1536,2048]:[0,1,2,3,4,6,8,10,12,16,20,24,32,40,48,64,80,96,128,192,256,512,1024];
 const v=+el.value;
 el.value=(step.dataset.step==='1'?choices.find(x=>x>v):choices.reverse().find(x=>x<v))??v;
 el.dispatchEvent(new Event('input',{bubbles:true}));
};
$('reset').onclick=()=>{
 if(mode==='system'){
  $('reserves').open=false;$('preset').value='gpu8';preset('gpu8');$('disk').value='';clearFilters();compareIds=[];sort='fit';direction=1;
 }else{
  $('model').value=defaultModel;
  $('modelFields').querySelectorAll('input').forEach(el=>el.value=el.defaultValue);
 }
 for(const id of ['quant','context','kv','margin'])$(id).selectedIndex=id==='context'||id==='margin'?1:0;
 $('parallel').value=1;$('advanced').open=false;
 render();
};
$('edit').onclick=()=>expand($('edit').getAttribute('aria-expanded')!=='true');
$('done').onclick=()=>{
 const bad=document.querySelector('[aria-invalid]');
 if(bad){bad.focus();return}
 expand(false);scrollResults();
};
$('search').oninput=$('filter').onchange=render;
$('results').onclick=e=>{
 const el=e.target.closest('button,tr[data-row]');
 if(!el)return;
 const d=el.dataset;
 if(d.row||d.open)inspect(d.row||d.open);
 if('list' in d)setMode('system');
 if('fitinfo' in d)openDialog('What counts as a fit?',help);
 if(d.sort){
  direction=sort===d.sort?-direction:1;sort=d.sort;render();
 }
 if('clear' in d){clearFilters();render();$('search').focus()}
 if(d.fix){expand(true);$(d.fix).focus()}
 if('back' in d){
  priorScroll=null;setMode('system');expand(true);scrollResults();$('preset').focus({preventScroll:true});
 }
 if(d.set){
  $(d.set).value=d.value;
  if(['kv','parallel'].includes(d.set))$('advanced').open=true;
  render();scrollResults();$('targetTitle')?.focus({preventScroll:true});
 }
};
$('theme').onclick=()=>{
 const dark=document.documentElement.classList.toggle('dark'),label=dark?'Use light theme':'Use dark theme';
 $('theme').innerHTML=icon(dark?'sun':'moon');$('theme').setAttribute('aria-label',label);$('theme').title=label;
};
function openDialog(title,html,wide=false){
 $('dialogTitle').textContent=title;
 $('dialogBody').innerHTML=html;
 $('dialog').classList.toggle('wide',wide);
 $('dialog').showModal();
 $('dialogBody').scrollTop=0;
}
$('close').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{
 if(e.target===$('dialog')){
  const {top,bottom,left,right}=$('dialog').getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)$('dialog').close();
 }
 const view=e.target.closest('[data-view]');
 if(view)inspect(view.dataset.view);
};
function compare(){
 const s=settings(),hw=hardware();
 const choices=[...new Set([...shown.map(x=>x.i),...catalog.map((_,i)=>i)])];
 if(!compareIds.length){
  const second=choices.find(i=>Math.abs(catalog[i].p-catalog[choices[0]].p)>.5);
  compareIds=[choices[0],second??choices[1]];
 }
 const cols=compareIds.map(i=>{
  const m=catalog[i],e=estimate(m,s);
  return {m,e,a:verdict(e,hw),i};
 });
 const fields=[['Compatibility',x=>badge(x.a)],['Lean memory',x=>size(x.e.low)],['Planning budget',x=>size(x.e.high)],['Weights',x=>size(x.e.weights)],['KV cache',x=>size(x.e.kv)],['Storage target',x=>n(x.e.disk)+' GB'],['Parameters',x=>num(x.m.p)+'B'],['Context limit',x=>cap(x.m)],['Typical use',x=>x.m.desc]];
 const note=`<p>${hardwareText(hw)} · ${$('quant').selectedOptions[0].text.split(' ·')[0]} · ${num(s.ctx)} tokens · ${s.parallel} session${s.parallel===1?'':'s'}</p>`;
 const body=`<div class="comparison"><span class="compareLabel">Model</span>${cols.map(({i,m},k)=>`<div class="choice">${logo(m)}<span class="choiceName" aria-hidden="true">${m.n}${icon("down")}</span><select data-col="${k}" aria-label="Comparison model ${k+1}">${catalog.map((item,j)=>`<option value="${j}" ${j===i?'selected':compareIds.includes(j)?'disabled':''}>${item.n}</option>`).join('')}</select></div>`).join('')}
 ${fields.map(([label,read])=>`<div class="line"><b>${label}</b>${cols.map(x=>`<div>${read(x)}</div>`).join('')}</div>`).join('')}
 <span class="compareLabel"></span>${cols.map(x=>`<button class="outline" data-view="${x.i}" aria-label="Plan for ${x.m.n}">Plan hardware</button>`).join('')}</div>`;
 if($('dialog').open)$('dialogBody').innerHTML=note+body;
 else openDialog('Compare models',note+body,true);
}
$('dialogBody').onchange=e=>{
 if(!e.target.matches('[data-col]'))return;
 const index=+e.target.dataset.col;
 compareIds[index]=+e.target.value;compare();
 $('dialogBody').querySelector('[data-col="'+index+'"]').focus({preventScroll:true});
};
$('compare').onclick=compare;
const specs=`<p>Start with installed capacity. Set aside what your operating system, display and other apps already use under <b>Reserves &amp; storage</b>.</p>
 <h3>Windows</h3><p>Open Task Manager with Ctrl + Shift + Esc. Under Performance, check Memory for system RAM and GPU for dedicated GPU memory.</p>
 <h3>macOS</h3><p>Open the Apple menu and choose About This Mac. On Apple silicon, enter the Memory value once under Unified.</p>
 <h3>Linux</h3><p>Use <code>free -h</code> to check RAM and your GPU vendor’s utility for dedicated VRAM. For example, use <code>nvidia-smi</code> on NVIDIA systems.</p>
 <p class="note">Presets are examples. This calculator does not scan your device.</p>`;
const privacy=`<h3>Your information</h3><p>All calculations run locally. The planner does not send or store hardware entries, detect your device or use analytics. Reloading resets the planner.</p>
 <h3>Model data</h3><p>The catalog is a curated snapshot of ${catalog.length} text models. Open a model to see its official card and configuration. For a model outside the catalog, choose <b>Plan hardware</b> and then <b>Custom model</b>.</p>
 <h3>References</h3><p>${external('https://github.com/ggml-org/llama.cpp/blob/master/tools/quantize/README.md','llama.cpp quantization guide')} · ${external('https://huggingface.co/docs/transformers/main/en/kv_cache','Transformers KV cache guide')}</p>
 <p class="hint">${external('https://rsms.me/inter/','Inter')} by Rasmus Andersson. Provider marks from ${external('https://github.com/lobehub/lobe-icons','Lobe Icons')} identify the respective owners.</p>`;
const help=`<p>Start with a hardware preset and adjust the installed memory. Choose <b>Plan hardware</b> to work backwards from a model. Each estimate covers a single loaded text model.</p>
 <h3>Reading your results</h3><p><b>Memory needed</b> runs from a lean estimate to a planning budget with room for variation. Available RAM and VRAM already exclude your reserves.</p>
 <div class="key">${[['good','Best fit','The full budget fits on the selected hardware.'],['tight','Tight fit','The lean estimate fits, but runtime buffers or storage may be tight.'],['fallback','CPU fallback','The model fits in RAM. CPU inference may be much slower.'],['unknown','Split uncertain','Only a mix of RAM and VRAM might work. Test your runtime.'],['bad','No fit','Memory, free disk space or the context limit blocks this setup.']].map(([kind,text,detail])=>`<div>${badge({kind,text,label:text})}<span>${detail}</span></div>`).join('')}</div>
 <p>“Models that fit” includes tight fits and CPU fallback. Displayed numbers are rounded. Fit checks use the full values. Best fits come first, with larger models first within that group. Memory fit alone cannot predict speed or quality.</p>
 <details><summary>How memory is calculated ${icon('down')}</summary>
 <p><b>Weights</b> use all parameters, including inactive experts, multiplied by effective bits per weight and divided by eight. The estimated bits are 4.9 for Q4_K_M, 5.7 for Q5_K_M, 6.56 for Q6_K, 8.5 for Q8_0 and 16 for FP16/BF16. A supplied file size takes precedence.</p>
 <p><b>KV cache</b> uses 2 × layers × KV heads × head dimension × total tokens per session × bytes per element × sessions. Count both prompt and output. FP16 uses 2 bytes, Q8 approximately 1.07 and Q4 approximately 0.6.</p>
 <p><b>Lean memory</b> adds weights, cache and a buffer of 5% of weights or 0.5 GiB, whichever is larger. The <b>planning budget</b> instead allows 12% or 1.5 GiB, whichever is larger, then adds your headroom percentage to the whole amount. These buffers are estimates.</p>
 <p>Dedicated GPU setups need at least 2 GiB free host RAM in this planner. RAM and VRAM are tested independently. Storage allows the weight files plus 20% and 2 GB. Multiple downloads or conversions may need more. One GiB is 2³⁰ bytes and one GB is 10⁹ bytes.</p>
 <p>These assumptions cover conventional full attention. They exclude training, vision encoders, speculative decoding, compressed or hybrid caches and distributed GPUs.</p></details>
 <details><summary>Running a model ${icon('down')}</summary><p>Check your chosen file, license, drivers and backend support before downloading. ${external('https://ollama.com/','Ollama')}, ${external('https://lmstudio.ai/','LM Studio')} and ${external('https://github.com/ggml-org/llama.cpp','llama.cpp')} are options for local inference. Try a short prompt first, then test a realistic workload.</p></details>
 <details><summary>Privacy &amp; sources ${icon('down')}</summary>${privacy}</details>`;
$('help').onclick=$('method').onclick=()=>openDialog('How it works',help);
$('privacy').onclick=()=>openDialog('Privacy & sources',privacy);
$('findSpecs').onclick=()=>openDialog('Find your hardware specs',specs);
render();
