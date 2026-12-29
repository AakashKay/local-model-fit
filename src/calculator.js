
"use strict";
const GiB = 2**30;
const QUANTS={q4:4.9,q5:5.7,q6:6.56,q8:8.5,fp16:16};
const hf='https://huggingface.co/';
const catalog=/*CATALOG*/;
function estimate(m,s,actualGB=null){
  const weights=(actualGB===null?m.p*1e9*QUANTS[s.q]/8:actualGB*1e9)/GiB;
  const kv=2*m.l*m.h*m.d*s.ctx*s.kv*s.parallel/GiB;
  const runtimeLow=Math.max(.5,.05*weights),runtimeHigh=Math.max(1.5,.12*weights);
  const baseline=weights+kv+runtimeHigh,headroom=baseline*s.margin;
  return {weights,kv,runtimeLow,runtimeHigh,headroom,low:weights+kv+runtimeLow,high:baseline+headroom,disk:(weights*GiB/1e9)*1.2+2,contextOK:s.ctx<=m.c};
}
function assess(e,hw){
  if(!e.contextOK)return {label:'Context exceeds cap',kind:'bad',pass:false};
  if(hw.disk!==null&&hw.disk<e.weights*GiB/1e9)return {label:'Insufficient storage',kind:'bad',pass:false};
  const ram=Math.max(0,hw.ram-hw.os),vram=Math.max(0,hw.vram-hw.gpu);
  let answer;
  if(hw.type==='dedicated'&&ram<2)answer={label:'Host RAM too tight',kind:'bad',pass:false};
  else if(hw.type==='dedicated'&&vram>=e.high)answer={label:'GPU memory fit',kind:'good',pass:true};
  else if(hw.type==='dedicated'&&vram>=e.low)answer={label:'GPU fit may be tight',kind:'tight',pass:true};
  else if(ram>=e.high)answer={label:hw.type==='unified'?'Unified memory fit':hw.type==='cpu'?'CPU memory fit':'RAM fit · CPU/offload',kind:hw.type==='dedicated'?'tight':'good',pass:true};
  else if(ram>=e.low)answer={label:hw.type==='unified'?'Unified fit may be tight':'CPU fit may be tight',kind:'tight',pass:true};
  else if(hw.type==='dedicated'&&ram+vram>=e.low)answer={label:'Split offload unverified',kind:'tight',pass:false};
  else answer={label:'Memory shortfall',kind:'bad',pass:false};
  if(answer.pass&&hw.disk!==null&&hw.disk<e.disk)answer={label:answer.label+' · disk tight',kind:'tight',pass:true};
  return answer;
}
function tier(x,tiers){return tiers.find(n=>n>=x)||Math.ceil(x/16)*16}

if(typeof module!=='undefined')module.exports={catalog,QUANTS,estimate,assess,tier};
