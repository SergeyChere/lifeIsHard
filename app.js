'use strict';
const sim=new Colony();
const $=id=>document.getElementById(id);
const canvas=$('board'), ctx=canvas.getContext('2d');
const soil=document.createElement('canvas'); soil.width=soil.height=SIDE;
const soilCtx=soil.getContext('2d'), soilImage=soilCtx.createImageData(SIDE,SIDE);
const zoomLevels=[1,2,4,10,20];
const INK={red:'#ff605c',blue:'#519fff',food:'#7fbf5f',grid:'#262d29',text:'#acb9b2',surface:'#111417'};
const DEFAULT_HINT='Scroll to zoom, right-drag to move the view.';
const tips={'1':'Drag to paint red cells.','2':'Drag to paint blue cells.','0':'Drag to erase cells.',inspect:'Click a site to follow its food supply.'};
let originX=0,originY=0,zoomIndex=0, tool='1', selected=null, drag=null, wheel=0;
let baseline, baseLayout=null, trace=[], hover=null, chartsDirty=true, tableTime=0;
let running=false, speed=1, frame=0, due=0, hintTimer=0;
const span=()=>SIDE/zoomLevels[zoomIndex];
const bound=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
function moveView(x,y){
  originX=bound(Math.round(x),0,SIDE-span()); originY=bound(Math.round(y),0,SIDE-span());
}

// ---------- history of the run ----------
function sample(){
  let r=0,b=0,f=0;
  for(let i=0;i<AREA;i++){const c=sim.board[i]; if(c===1)r++; else if(c===2)b++; f+=sim.food[i]}
  return [sim.turn,r,b,f/(AREA*CAPACITY)*100];
}
function resetTrace(){trace=[sample()];hover=null;chartsDirty=true}
function advance(){
  sim.step(); trace.push(sample());
  if(trace.length>20000){const last=trace.length-1;trace=trace.filter((_,k)=>k%2===0||k===last)}
  chartsDirty=true;
}

// ---------- board ----------
function drawBoard(){
  const pixels=Math.max(1,Math.round(canvas.getBoundingClientRect().width*Math.min(devicePixelRatio||1,2)));
  if(canvas.width!==pixels||canvas.height!==pixels)canvas.width=canvas.height=pixels;
  const count=span(), unit=pixels/count;
  if($('soil').checked){
    const d=soilImage.data;
    for(let i=0;i<AREA;i++){const t=sim.food[i]/CAPACITY,k=i*4;d[k]=10+14*t;d[k+1]=10+52*t;d[k+2]=10+22*t;d[k+3]=255}
    soilCtx.putImageData(soilImage,0,0);
    ctx.imageSmoothingEnabled=false;ctx.drawImage(soil,originX,originY,count,count,0,0,pixels,pixels);
  }else{ctx.fillStyle='#000';ctx.fillRect(0,0,pixels,pixels)}
  if(unit>=5){
    ctx.strokeStyle='#202623';ctx.lineWidth=1;ctx.beginPath();
    for(let n=0;n<=count;n++){const p=Math.round(n*unit)+.5;ctx.moveTo(p,0);ctx.lineTo(p,pixels);ctx.moveTo(0,p);ctx.lineTo(pixels,p)}
    ctx.stroke();
  }
  let red=0,blue=0;
  for(let i=0;i<AREA;i++){
    const c=sim.board[i];if(!c)continue;
    if(c===1)red++;else blue++;
    const x=i%SIDE-originX,y=Math.floor(i/SIDE)-originY;
    if(x<0||y<0||x>=count||y>=count)continue;
    const px=x*unit,py=y*unit;
    ctx.fillStyle=c===1?INK.red:INK.blue;
    if(c===1 || unit<4)ctx.fillRect(px+.08*unit,py+.08*unit,unit*.84,unit*.84);
    else{ctx.beginPath();ctx.moveTo(px+unit/2,py);ctx.lineTo(px+unit,py+unit/2);ctx.lineTo(px+unit/2,py+unit);ctx.lineTo(px,py+unit/2);ctx.closePath();ctx.fill()}
  }
  if(selected!==null){
    const x=selected%SIDE-originX,y=Math.floor(selected/SIDE)-originY;
    ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(x*unit+.5,y*unit+.5,unit-1,unit-1);
    const s=selected, resting=sim.resources&&!sim.board[s]&&!sim.food[s];
    const wait=resting?Math.max(0,sim.ready[s]-sim.season-1):0;
    const fallow=sim.resources&&sim.forgiveness&&sim.visits[s]&&!sim.board[s]&&sim.food[s]===CAPACITY;
    $('detail').textContent='Site ('+(s%SIDE+1)+', '+(Math.floor(s/SIDE)+1)+') · '+['Empty','Red','Blue'][sim.board[s]]+' · Food '+sim.food[s]+'/10 · Returns '+sim.visits[s]+' · Exhaustion delay '+(10+sim.visits[s])+' turns'+(wait?' · Rest remaining '+wait:'')+(fallow?' · Fallow '+sim.fallow[s]+'/'+FORGIVE:'');
  }else $('detail').textContent='Select Inspect and click a site to see its food and recovery history.';
  $('red').textContent=red;$('blue').textContent=blue;$('turn').textContent=sim.turn;
}

// ---------- charts ----------
function niceMax(v){
  if(v<=0)return 10;
  const p=10**Math.floor(Math.log10(v));
  for(const m of [1,2,2.5,5,10])if(m*p>=v)return m*p;
}
function geometry(el){
  const r=el.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
  const w=Math.max(1,Math.round(r.width*dpr)),h=Math.max(1,Math.round(r.height*dpr));
  if(el.width!==w||el.height!==h){el.width=w;el.height=h}
  const c=el.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
  const W=r.width,H=r.height,L=52,R=88,T=10,B=24;
  const t0=trace[0][0],t1=Math.max(trace[trace.length-1][0],t0+10);
  return {c,W,H,L,R,T,B,pw:W-L-R,ph:H-T-B,t0,t1,X:t=>L+(t-t0)/(t1-t0)*(W-L-R)};
}
function plot(el,series,yMax,fmt){
  const g=geometry(el),{c,L,T,pw,ph,X}=g,Y=v=>T+ph-v/yMax*ph;
  c.clearRect(0,0,g.W,g.H);
  c.font='12px system-ui,sans-serif';c.lineWidth=1;
  for(let k=0;k<=4;k++){
    const v=yMax*k/4,y=Math.round(Y(v))+.5;
    c.strokeStyle=INK.grid;c.beginPath();c.moveTo(L,y);c.lineTo(L+pw,y);c.stroke();
    c.fillStyle=INK.text;c.textAlign='right';c.textBaseline='middle';c.fillText(fmt(v),L-8,y);
  }
  c.textBaseline='top';c.textAlign='left';c.fillText('Turn '+g.t0,L,T+ph+7);
  c.textAlign='right';c.fillText('Turn '+trace[trace.length-1][0],L+pw,T+ph+7);
  const stride=Math.max(1,Math.floor(trace.length/pw)),last=trace[trace.length-1];
  c.lineWidth=2;c.lineJoin=c.lineCap='round';
  for(const s of series){
    c.strokeStyle=s.color;c.beginPath();
    for(let k=0;k<trace.length;k+=stride){const p=trace[k];k?c.lineTo(X(p[0]),Y(p[s.col])):c.moveTo(X(p[0]),Y(p[s.col]))}
    c.lineTo(X(last[0]),Y(last[s.col]));c.stroke();
  }
  // direct labels at the line ends, nudged apart so they never overlap
  const labels=series.map(s=>({s,y:Y(last[s.col])})).sort((a,b)=>a.y-b.y);
  for(let k=1;k<labels.length;k++)labels[k].y=Math.max(labels[k].y,labels[k-1].y+15);
  c.textAlign='left';c.textBaseline='middle';c.fillStyle=INK.text;
  for(const l of labels)c.fillText((l.s.name?l.s.name+' ':'')+fmt(last[l.s.col]),X(last[0])+8,bound(l.y,T+6,T+ph));
  if(hover!==null){
    const p=trace[hover],x=Math.round(X(p[0]))+.5;
    c.strokeStyle=INK.text;c.lineWidth=1;c.beginPath();c.moveTo(x,T);c.lineTo(x,T+ph);c.stroke();
    for(const s of series){c.beginPath();c.arc(X(p[0]),Y(p[s.col]),5,0,7);c.fillStyle=s.color;c.fill();c.lineWidth=2;c.strokeStyle=INK.surface;c.stroke()}
  }
}
function drawCharts(){
  const peak=trace.reduce((m,p)=>Math.max(m,p[1],p[2]),0);
  plot($('popChart'),[{col:1,color:INK.red,name:'Red'},{col:2,color:INK.blue,name:'Blue'}],niceMax(peak),v=>String(Math.round(v)));
  plot($('foodChart'),[{col:3,color:INK.food}],100,v=>(Number.isInteger(v)?v:v.toFixed(1))+'%');
  for(const [id,text] of [['popTip',p=>'Turn '+p[0]+' · Red '+p[1]+' · Blue '+p[2]],['foodTip',p=>'Turn '+p[0]+' · Food '+p[3].toFixed(1)+'%']]){
    const tip=$(id);
    if(hover===null){tip.hidden=true;continue}
    const g=geometry(tip.previousElementSibling),x=g.X(trace[hover][0]);
    tip.hidden=false;tip.textContent=text(trace[hover]);
    tip.style.left=Math.min(x+12,g.W-tip.offsetWidth-4)+'px';
  }
  chartsDirty=false;
}
function renderTable(){
  const box=$('historyTable');if(!box.parentElement.open)return;
  const n=trace.length,stride=Math.max(1,Math.ceil(n/200));let rows='';
  for(let k=0;k<n;k+=stride){const p=trace[k];rows+='<tr><td>'+p[0]+'</td><td>'+p[1]+'</td><td>'+p[2]+'</td><td>'+p[3].toFixed(1)+'%</td></tr>'}
  if((n-1)%stride){const p=trace[n-1];rows+='<tr><td>'+p[0]+'</td><td>'+p[1]+'</td><td>'+p[2]+'</td><td>'+p[3].toFixed(1)+'%</td></tr>'}
  box.innerHTML='<table><thead><tr><th>Turn</th><th>Red</th><th>Blue</th><th>Food</th></tr></thead><tbody>'+rows+'</tbody></table>'+(stride>1?'<p class="note">Every '+stride+'th turn shown.</p>':'');
  tableTime=performance.now();
}
for(const el of [$('popChart'),$('foodChart')]){
  el.onpointermove=e=>{
    const g=geometry(el),x=e.clientX-el.getBoundingClientRect().left;
    const t=g.t0+(x-g.L)/g.pw*(g.t1-g.t0);let lo=0,hi=trace.length-1;
    while(lo<hi){const mid=(lo+hi)>>1;if(trace[mid][0]<t)lo=mid+1;else hi=mid}
    if(lo>0&&Math.abs(trace[lo-1][0]-t)<Math.abs(trace[lo][0]-t))lo--;
    hover=lo;drawCharts();
  };
  el.onpointerleave=()=>{hover=null;drawCharts()};
}
$('historyTable').parentElement.ontoggle=renderTable;

function draw(){
  drawBoard();
  if(chartsDirty)drawCharts();
  if(!running||performance.now()-tableTime>500)renderTable();
  $('speed').textContent=speed+'×';$('zoom').textContent=zoomLevels[zoomIndex]+'×';
  $('in').disabled=zoomIndex===zoomLevels.length-1;$('out').disabled=zoomIndex===0;
  $('slower').disabled=speed===1;$('faster').disabled=speed===100;
  $('run').textContent=running?'Pause':'Run';$('status').textContent=running?'Running':'Paused';
}

// ---------- playback ----------
function pause(){running=false;cancelAnimationFrame(frame)}
function animate(now){
  if(!running)return;
  const deadline=performance.now()+11; let changed=false;
  while(running && now>=due && performance.now()<deadline){advance();changed=true;due+=160/speed}
  due=Math.max(due,now-32);
  if(changed) draw();
  frame=requestAnimationFrame(animate);
}
$('run').onclick=()=>{if(running)pause();else{running=true;due=performance.now()+160/speed;frame=requestAnimationFrame(animate)}draw()};
$('step').onclick=()=>{pause();advance();draw()};
function snapshot(){sim.turn=0;sim.resetStats();baseline=sim.snapshot();resetTrace()}
function restart(){pause();sim.restore(baseline);resetTrace();draw()}
$('rewind').onclick=restart;
$('reroll').onclick=()=>{baseline.seed=Math.floor(Math.random()*4294967296);restart()};
function fresh(random,layout){
  pause();
  if(random){sim.randomize(layout);baseLayout={layout:sim.layout,traits:copyTraits()}}
  else{sim.clear();baseLayout=null}
  selected=null;moveView((SIDE-span())/2,(SIDE-span())/2);snapshot();draw();
}
$('clear').onclick=()=>fresh(false);$('random').onclick=()=>fresh(true);
function changeSpeed(up){speed=bound(up?speed*10:speed/10,1,100);due=performance.now()+160/speed;draw()}
$('slower').onclick=()=>changeSpeed(false);$('faster').onclick=()=>changeSpeed(true);

// ---------- rules and colors ----------
const FLAGS=['race','resources','migration','forgiveness'];
for(const id of FLAGS)$(id).onchange=e=>{
  sim[id]=e.target.checked;
  if(id==='resources'&&sim.resources)for(let i=0;i<AREA;i++)if(sim.board[i])sim.ready[i]=0;
  draw();
};
$('soil').onchange=draw;
const copyTraits=()=>JSON.parse(JSON.stringify(sim.traits));
for(const c of [1,2])for(const k of ['min','max'])for(let n=1;n<=10;n++)$(k+c).add(new Option(String(n),String(n)));
function showTraits(){for(const c of [1,2]){$('min'+c).value=sim.traits[c].min;$('max'+c).value=sim.traits[c].max;$('raid'+c).checked=sim.traits[c].raid}}
for(const c of [1,2])for(const k of ['min','max','raid'])$(k+c).onchange=()=>{
  let min=Number($('min'+c).value),max=Number($('max'+c).value);
  if(min>max){if(k==='min')max=min;else min=max}
  sim.traits[c]={min,max,raid:$('raid'+c).checked};showTraits();
};

// ---------- view ----------
function zoom(delta){
  const x=selected===null?originX+span()/2:selected%SIDE;
  const y=selected===null?originY+span()/2:Math.floor(selected/SIDE);
  zoomIndex=bound(zoomIndex+delta,0,zoomLevels.length-1);moveView(x-span()/2,y-span()/2);draw();
}
$('in').onclick=()=>zoom(1);$('out').onclick=()=>zoom(-1);
canvas.addEventListener('wheel',e=>{
  e.preventDefault();wheel+=e.deltaMode?e.deltaY*40:e.deltaY;
  if(Math.abs(wheel)<60)return;
  const next=bound(zoomIndex+(wheel<0?1:-1),0,zoomLevels.length-1);wheel=0;
  if(next===zoomIndex)return;
  const r=canvas.getBoundingClientRect(),fx=bound((e.clientX-r.left)/r.width,0,1),fy=bound((e.clientY-r.top)/r.height,0,1);
  const cx=originX+fx*span(),cy=originY+fy*span();
  zoomIndex=next;moveView(cx-fx*span(),cy-fy*span());draw();
},{passive:false});
function hint(text,ms){
  clearTimeout(hintTimer);$('hint').textContent=text;
  if(ms)hintTimer=setTimeout(()=>$('hint').textContent=tips[tool]+' '+DEFAULT_HINT,ms);
}
for(const b of document.querySelectorAll('[data-tool]')){
  b.onclick=()=>{tool=b.dataset.tool;for(const other of document.querySelectorAll('[data-tool]'))other.setAttribute('aria-pressed',String(other===b));hint(tips[tool]+' '+DEFAULT_HINT)};
}

// ---------- pointer input ----------
function position(e){
  const rect=canvas.getBoundingClientRect();
  const x=Math.floor((e.clientX-rect.left)*span()/rect.width),y=Math.floor((e.clientY-rect.top)*span()/rect.height);
  return x>=0&&y>=0&&x<span()&&y<span()?[x+originX,y+originY]:null;
}
function paintTo(pt){
  if(!pt){drag.last=null;return}
  const [x,y]=pt,[a,b]=drag.last||pt,n=Math.max(1,Math.abs(x-a),Math.abs(y-b));
  for(let t=1;t<=n;t++){
    selected=Math.round(a+(x-a)*t/n)+SIDE*Math.round(b+(y-b)*t/n);
    if(sim.paint(selected,Number(tool))) drag.changed=true;
  }
  drag.last=pt;draw();
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onmousedown=e=>{if(e.button===1)e.preventDefault()};
canvas.onpointerdown=e=>{
  if(drag)return;const pt=position(e);if(!pt)return;
  const pan=e.button===1||e.button===2;
  if(!pan&&e.button!==0)return;
  if(!pan&&tool==='inspect'){selected=pt[1]*SIDE+pt[0];draw();return}
  drag={id:e.pointerId,pan,last:null,changed:false,x:e.clientX,y:e.clientY,ox:originX,oy:originY};
  canvas.setPointerCapture(e.pointerId);
  if(pan)canvas.style.cursor='grabbing';else{pause();paintTo(pt)}
};
canvas.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(drag.pan){const ratio=span()/canvas.getBoundingClientRect().width;moveView(drag.ox+(drag.x-e.clientX)*ratio,drag.oy+(drag.y-e.clientY)*ratio);draw()}
  else paintTo(position(e));
};
canvas.onlostpointercapture=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(drag.changed){baseLayout=null;snapshot()}
  canvas.style.cursor='';drag=null;draw();
};
canvas.onkeydown=e=>{
  const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!d && e.key!==' ' && e.key!=='Enter')return;e.preventDefault();
  if(selected===null)selected=Math.floor(originY+span()/2)*SIDE+Math.floor(originX+span()/2);
  if(d){const x=bound(selected%SIDE+d[0],0,SIDE-1),y=bound(Math.floor(selected/SIDE)+d[1],0,SIDE-1);selected=y*SIDE+x;moveView(Math.min(x,Math.max(originX,x-span()+1)),Math.min(y,Math.max(originY,y-span()+1)))}
  else if(['0','1','2'].includes(tool)){pause();if(sim.paint(selected,Number(tool))){baseLayout=null;snapshot()}}
  draw();
};

// ---------- shareable links ----------
// #f=1111&t=3-6-1.3-6-1&s=<race seed> plus either l=<layout seed>&lt=<traits at layout time>
// or b=<run-length encoded starting cells with their maturity clocks>.
const encodeTraits=t=>[1,2].map(c=>t[c].min+'-'+t[c].max+'-'+(t[c].raid?1:0)).join('.');
function decodeTraits(text){
  const parts=String(text).split('.').map(p=>p.split('-').map(Number));
  if(parts.length!==2||parts.some(p=>p.length!==3||p[0]<1||p[1]>10||p[0]>p[1]||!p.every(Number.isInteger)))throw new Error('traits');
  return {1:{min:parts[0][0],max:parts[0][1],raid:!!parts[0][2]},2:{min:parts[1][0],max:parts[1][1],raid:!!parts[1][2]}};
}
function encodeBoard(){
  let out='',prev='',run=0;
  const flush=()=>{if(run)out+=(run>1?run:'')+prev};
  for(let i=0;i<AREA;i++){
    const c=baseline.board[i],k=Math.max(1,Math.min(10,baseline.clocks[i]));
    const sym=!c?'.':String.fromCharCode((c===1?97:65)+k-1);
    if(sym===prev)run++;else{flush();prev=sym;run=1}
  }
  flush();return out;
}
function decodeBoard(text){
  const cells=[];let i=0;
  for(const m of String(text).matchAll(/(\d*)([.a-jA-J])/g)){
    const n=m[1]?Number(m[1]):1,s=m[2];
    for(let k=0;k<n;k++,i++)if(s!=='.'&&i<AREA)cells.push([i,s<'a'?2:1,s.toLowerCase().charCodeAt(0)-96]);
  }
  if(i!==AREA)throw new Error('board');
  return cells;
}
function linkHash(){
  const p=new URLSearchParams();
  p.set('f',FLAGS.map(f=>sim[f]?1:0).join(''));p.set('t',encodeTraits(sim.traits));p.set('s',String(baseline.seed));
  if(baseLayout){p.set('l',String(baseLayout.layout));p.set('lt',encodeTraits(baseLayout.traits))}
  else p.set('b',encodeBoard());
  return p.toString();
}
function applyHash(hash){
  const p=new URLSearchParams(hash.replace(/^#/,''));
  if(!p.has('s')||!(p.has('l')||p.has('b')))return false;
  const flags=p.get('f')||'1111',traits=decodeTraits(p.get('t')||'3-6-1.3-6-1'),seed=Number(p.get('s'))>>>0;
  if(!/^[01]{4}$/.test(flags))throw new Error('flags');
  FLAGS.forEach((f,k)=>{sim[f]=flags[k]==='1';$(f).checked=sim[f]});
  if(p.has('l')){
    sim.traits=decodeTraits(p.get('lt')||'3-6-1.3-6-1');
    fresh(true,Number(p.get('l'))>>>0);
  }else{
    const cells=decodeBoard(p.get('b'));fresh(false);
    for(const [i,c,k] of cells){sim.board[i]=c;sim.clocks[i]=k}
  }
  sim.seed=seed;sim.traits=traits;showTraits();snapshot();draw();
  return true;
}
$('share').onclick=async()=>{
  const hash=linkHash(),url=location.href.split('#')[0]+'#'+hash;
  try{history.replaceState(null,'','#'+hash)}catch(e){}
  const soilNote=baseline.food.every(f=>f===CAPACITY)&&!baseline.visits.some(Boolean)?'':' Soil history is not included.';
  try{await navigator.clipboard.writeText(url);hint('Link copied: it opens this starting position, race, rules and colors.'+soilNote,6000)}
  catch(e){hint('Link is in the address bar: copy it from there.'+soilNote,6000)}
};

window.addEventListener('resize',()=>{chartsDirty=true;draw()});window.addEventListener('pagehide',pause);
showTraits();snapshot();hint(tips[tool]+' '+DEFAULT_HINT);
try{if(!applyHash(location.hash))draw()}catch(e){fresh(false);hint('That link could not be read, so the board starts empty.',6000)}
