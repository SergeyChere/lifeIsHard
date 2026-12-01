'use strict';
// Core rules are always on in the page (CLAUDE.md); food and the race change only through the No food / No race experiments.
const CORE=['migration','forgiveness','bellyOn','aging'];
const coreOn=s=>{for(const k of CORE)s[k]=true;return s};
let sim=coreOn(new Colony());
const timeline=new TurnHistory();
const $=id=>document.getElementById(id);
const canvas=$('board'), ctx=canvas.getContext('2d');
const soil=document.createElement('canvas'); soil.width=soil.height=SIDE;
const soilCtx=soil.getContext('2d');
let soilImage=soilCtx.createImageData(SIDE,SIDE);
// zoom levels that still show at least 5 sites across
const zoomChoices=()=>[1,2,4,10,20].filter(z=>SIDE/z>=5);
let zoomLevels=zoomChoices();
const CULT=[null,
  {name:'Red',color:'#ff605c',key:'R'},{name:'Blue',color:'#519fff',key:'B'},{name:'Yellow',color:'#d9a514',key:'Y'},
  {name:'Green',color:'#12b394',key:'G'},{name:'White',color:'#e9edea',key:'W'}];
const IDS=[1,2,3,4,5];
const INK={food:'#b7a99a',grid:'#262d29',text:'#acb9b2',surface:'#111417'};
const DEFAULT_HINT='Scroll to zoom, right-drag to move the view.';
const tips={'0':'Drag to erase cells.',inspect:'Click a site to follow its food supply.'};
for(const c of IDS)tips[c]='Drag to paint '+CULT[c].name.toLowerCase()+' cells.';
const KIND_TINT=[[36,32,26],[14,30,48],[34,38,14],[12,34,16]]; // per kind, scaled by food
const RUN_ONLY=['dividing','eating','conversion','soilMemory','thrift']; // set by Isolate or sweeps, not stored in links
const FLAGS=RULE_FLAGS.filter(f=>f!=='memory'&&f!=='tragedy'&&f!=='mini'&&f!=='shock'&&f!=='progressive'&&f!=='kinds'&&!RUN_ONLY.includes(f)); // links keep their old r= layout; Culture memory travels as m=1, Mass tragedy as x=1
let seekVersion=0, seeking=false;
let originX=0,originY=0,zoomIndex=0, tool='1', selected=null, drag=null, wheel=0;
let baseline, baseLayout=null, trace=[], hover=null, chartsDirty=true, tableTime=0;
let running=false, speed=1, frame=0, due=0, hintTimer=0, pool=[1,2,3,4,5];
const span=()=>SIDE/zoomLevels[zoomIndex];
const bound=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
function moveView(x,y){originX=bound(Math.round(x),0,SIDE-span());originY=bound(Math.round(y),0,SIDE-span())}

// ---------- cell markers (shape + color, so culture never relies on color alone) ----------
function shape(c2,c,x,y,u,color){
  c2.fillStyle=color||CULT[c].color;c2.beginPath();
  const m=u/2,cx=x+m,cy=y+m;
  if(c===1){c2.rect(x+.1*u,y+.1*u,.8*u,.8*u)}
  else if(c===2){c2.moveTo(cx,y);c2.lineTo(x+u,cy);c2.lineTo(cx,y+u);c2.lineTo(x,cy);c2.closePath()}
  else if(c===3){c2.arc(cx,cy,.44*u,0,7)}
  else if(c===4){c2.moveTo(cx,y+.06*u);c2.lineTo(x+.96*u,y+.9*u);c2.lineTo(x+.04*u,y+.9*u);c2.closePath()}
  else{const w=.3*u;c2.rect(cx-w/2,y+.06*u,w,.88*u);c2.rect(x+.06*u,cy-w/2,.88*u,w)}
  c2.fill();
}
function marker(c,size=12){
  const k=document.createElement('canvas'),d=Math.min(devicePixelRatio||1,2);
  k.width=k.height=size*d;k.style.width=k.style.height=size+'px';k.className='mark';
  shape(k.getContext('2d'),c,0,0,size*d);return k;
}
for(const c of IDS){
  const s=document.createElement('span');s.append(marker(c),' '+CULT[c].name+' ');const b=document.createElement('b');b.id='n'+c;b.textContent='0';s.append(b);$('counts').append(s);
  const l=document.createElement('span');l.append(marker(c),' '+CULT[c].name);$('legend').append(l);
  document.querySelector('[data-tool="'+c+'"]').prepend(marker(c),' ');
}

// ---------- history of the run ----------
// ---------- colour evolution ----------
function hsl(h,s,l){ // to an [r,g,b] triple
  s/=100;l/=100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l),f=n=>l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1)));
  return [Math.round(255*f(0)),Math.round(255*f(8)),Math.round(255*f(4))];
}
const HUE_RGB=Array.from({length:360},(_,h)=>hsl(h,72,60)), HUE_CSS=HUE_RGB.map(([r,g,b])=>`rgb(${r},${g},${b})`);
// Gradual culture: the colour of each pentagon cell, blended from the five vertex colours by closeness.
const hexRGB=h=>[1,3,5].map(k=>parseInt(h.slice(k,k+2),16));
const PENT_RGB=PENT_XY.map(([x,y])=>{
  let w=0,acc=[0,0,0];
  for(const c of IDS){const [vx,vy]=PENT_XY[PENT_VERTEX[c]],d=Math.hypot(x-vx,y-vy)+1e-3,k=1/d**3,rgb=hexRGB(CULT[c].color);w+=k;for(let j=0;j<3;j++)acc[j]+=rgb[j]*k}
  return acc.map(v=>Math.round(v/w));
}), PENT_CSS=PENT_RGB.map(([r,g,b])=>`rgb(${r},${g},${b})`);
const BINS=36; // 10-degree slices of the colour wheel
// Shades that lie within 30 degrees of each other (3 empty slices or fewer between them) form one colour group.
function colorGroups(hist){
  const occ=Array.from(hist,b=>b>0);
  if(occ.every(Boolean))return 1;
  const start=occ.indexOf(false);if(start<0||!occ.some(Boolean))return 0;
  let groups=0,gap=99;
  for(let k=1;k<=BINS;k++){if(occ[(start+k)%BINS]){if(gap>=3)groups++;gap=0}else gap++}
  return groups;
}
function sample(){
  // columns: 0 turn, 1-5 population per culture, 6 food %, 7 shade histogram, 8-12 mean age per culture
  const n=[sim.turn,0,0,0,0,0,0,null,0,0,0,0,0];let f=0,cap=0;const hist=sim.hueOn?new Uint16Array(BINS):null;
  for(let i=0;i<AREA;i++){const c=sim.board[i];n[c]++;f+=sim.food[i];cap+=sim.cap[i];if(c){n[7+c]+=sim.age[i];if(hist)hist[Math.floor(sim.hue[i]/10)]++}}
  for(let c=1;c<=5;c++)n[7+c]=n[c]?n[7+c]/n[c]:0;
  n[0]=sim.turn;n[6]=cap?f/cap*100:0;n[7]=hist;return n;
}
function resetTrace(){trace=[sample()];hover=null;chartsDirty=true}
function advance(){
  const replay = sim.turn < timeline.last;
  timeline.advance(sim);
  if(sim.stats&&sim.stats.tragedy)hint('Mass tragedy at turn '+sim.turn+': '+sim.stats.tragedy+' cells died at random.',5000);
  else if(sim.stats&&sim.stats.shock)hint('Soil shock at turn '+sim.turn+': '+sim.stats.shock+' site'+(sim.stats.shock===1?'':'s')+' lost 1-3 food.',3000);
  else if(sim.stats&&sim.stats.mini)hint('Mini tragedy at turn '+sim.turn+': '+sim.stats.mini+' cell'+(sim.stats.mini===1?'':'s')+' died at random.',3000);
  if (replay) {
    if (timeline.decisions.has(sim.turn)) showRules();
  } else {
    trace.push(sample());
    if(trace.length>20000){const last=trace.length-1;trace=trace.filter((_,k)=>k%2===0||k===last);hover=null}
  }
  chartsDirty=true;
}

function editHistory(event, applied=false) {
  timeline.edit(sim, event, applied);
  while (trace.length && trace.at(-1)[0] >= sim.turn) trace.pop();
  trace.push(sample());
  hover=null; chartsDirty=true;
}

// Checkboxes on the page and the engine flags they drive (No food and No race read the flag inverted).
const CHECKS=[['wrap','wrap'],['selection','selection'],['gradual','gradual'],['memory','memory'],['tragedy','tragedy'],['mini','mini'],['shock','shock'],['progressive','progressive'],['kinds','kinds'],['hueOn','hueOn'],['noFood','resources',true],['noRace','race',true]];
function showRules() {
  for (const [id,key,inv] of CHECKS) $(id).checked=inv?!sim[key]:sim[key];
  $('land').checked=sim.landSeed!==null;
  showTraits();
}

const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
$('historyTurn').oninput=async e=>{
  const target=Number(e.target.value), version=++seekVersion;
  pause();
  seeking=true;
  syncTimeline(target);
  $('run').textContent='Run'; $('status').textContent='Seeking…';
  await nextFrame();
  if (version!==seekVersion) return;
  try {
    const restored=await timeline.seek(target,nextFrame,()=>version!==seekVersion);
    if (version!==seekVersion || !restored) return;
    sim=restored;
    showRules();
  } finally {
    if (version===seekVersion) { seeking=false; chartsDirty=true; draw(); }
  }
};

// Drawing at turn 0 sets the starting position. Drawing at any later turn is the Hand of God:
// the run keeps its history up to this turn and goes on from here with the new cells.
function handOfGod(cells,hungry){
  const placed=cells.filter(([,c])=>c).length,erased=cells.length-placed;
  const hungryNote=hungry?' Cells on land with no food will move or die next turn'+(sim.bellyOn?' unless a reserve carries them.':'.'):'';
  if(sim.turn===0){
    baseLayout=null;snapshot();
    if(hungry)hint('Placed on land with no food: those cells will move or die next turn'+(sim.bellyOn?' unless a reserve carries them.':'.'),5000);
    return;
  }
  const branch=sim.turn<timeline.last;
  editHistory({type:'paint',cells},true);
  const what=[placed&&placed+' cell'+(placed>1?'s':'')+' placed',erased&&erased+' erased'].filter(Boolean).join(', ');
  hint('Hand of God at turn '+sim.turn+': '+what+'. Run goes on from here'+(branch?'; the old future is replaced.':'.')+hungryNote,7000);
}
let markKey='';
function syncTimeline(turn) {
  const slider=$('historyTurn');
  slider.max=timeline.last;
  slider.value=turn;
  slider.disabled=timeline.last===0;
  slider.setAttribute('aria-valuetext','Turn '+turn+' of '+timeline.last);
  $('historyPosition').textContent=turn+' / '+timeline.last;
  const mb=n=>(n/1048576).toFixed(1);
  $('historyMemory').textContent='Saved moments: '+timeline.points.length+' · '+mb(timeline.bytes)+' MB of '+mb(timeline.budget)+' MB · one every '+timeline.stride+' turns';
  const hands=timeline.handTurns(),key=timeline.last+':'+hands.join(',');
  if(key!==markKey){
    markKey=key;const box=$('historyMarks');box.textContent='';
    for(const t of hands){const m=document.createElement('span');m.style.left=(timeline.last?t/timeline.last*100:0)+'%';m.title='Hand of God at turn '+t;box.append(m)}
  }
  document.querySelector('aside').inert=seeking;
  document.querySelector('.cultures').inert=seeking;
}

// ---------- board ----------
function drawBoard(){
  const pixels=Math.max(1,Math.round(canvas.getBoundingClientRect().width*Math.min(devicePixelRatio||1,2)));
  if(canvas.width!==pixels||canvas.height!==pixels)canvas.width=canvas.height=pixels;
  const count=span(), unit=pixels/count;
  if($('soil').checked){
    if(soil.width!==SIDE){soil.width=soil.height=SIDE;soilImage=soilCtx.createImageData(SIDE,SIDE)}
    const d=soilImage.data;
    // Food kinds tint the soil: farmland brown, water blue, pasture olive, forest green (brighter = more food)
    for(let i=0;i<AREA;i++){const t=sim.food[i]/CAPACITY,k=i*4,tint=sim.kinds?KIND_TINT[sim.kind[i]]:KIND_TINT[0];d[k]=8+tint[0]*(0.25+t);d[k+1]=8+tint[1]*(0.25+t);d[k+2]=8+tint[2]*(0.25+t);d[k+3]=255}
    soilCtx.putImageData(soilImage,0,0);
    ctx.imageSmoothingEnabled=false;ctx.drawImage(soil,originX,originY,count,count,0,0,pixels,pixels);
  }else{ctx.fillStyle='#000';ctx.fillRect(0,0,pixels,pixels)}
  if(unit>=5){
    ctx.strokeStyle='#202623';ctx.lineWidth=1;ctx.beginPath();
    for(let n=0;n<=count;n++){const p=Math.round(n*unit)+.5;ctx.moveTo(p,0);ctx.lineTo(p,pixels);ctx.moveTo(0,p);ctx.lineTo(pixels,p)}
    ctx.stroke();
  }
  const hueMode=sim.hueOn, pent=!hueMode&&sim.gradual, cellImage=(hueMode||pent)&&unit<4?ctx.createImageData(count,count):null, cellData=cellImage&&cellImage.data;
  const n=[0,0,0,0,0,0],mat=[0,0,0,0,0,0],bel=[0,0,0,0,0,0],ages=[0,0,0,0,0,0];
  for(let i=0;i<AREA;i++){
    const c=sim.board[i];if(!c)continue;
    n[c]++;mat[c]+=sim.gMat[i];bel[c]+=sim.selection?sim.gBelly[i]:sim.traits[c].belly;ages[c]+=sim.age[i];
    const x=i%SIDE-originX,y=Math.floor(i/SIDE)-originY;
    if(x<0||y<0||x>=count||y>=count)continue;
    if((hueMode||pent)&&unit<4){const k=(y*count+x)*4,rgb=pent?PENT_RGB[sim.pos[i]]:HUE_RGB[sim.hue[i]];cellData[k]=rgb[0];cellData[k+1]=rgb[1];cellData[k+2]=rgb[2];cellData[k+3]=255}
    else if(unit<4){ctx.fillStyle=CULT[c].color;ctx.fillRect(x*unit+.08*unit,y*unit+.08*unit,unit*.84,unit*.84)}
    else if(pent)shape(ctx,sim.shape[i]||c,x*unit,y*unit,unit,PENT_CSS[sim.pos[i]]);
    else shape(ctx,c,x*unit,y*unit,unit,hueMode?HUE_CSS[sim.hue[i]]:null);
  }
  if(cellImage){
    const k=document.createElement('canvas');k.width=k.height=count;k.getContext('2d').putImageData(cellImage,0,0);
    ctx.imageSmoothingEnabled=false;ctx.drawImage(k,0,0,pixels,pixels);
  }
  if(selected!==null){
    const x=selected%SIDE-originX,y=Math.floor(selected/SIDE)-originY;
    ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(x*unit+.5,y*unit+.5,unit-1,unit-1);
    $('detail').textContent=describe(selected);
  }else $('detail').textContent='Select Inspect and click a site to see its food and recovery history.';
  $('turn').textContent=sim.turn;
  for(const c of IDS){
    $('n'+c).textContent=n[c];
    $('now'+c).textContent=n[c]?'Maturity '+(mat[c]/n[c]).toFixed(1)+' · Endurance '+(bel[c]/n[c]/10).toFixed(2)+' · Age '+(ages[c]/n[c]).toFixed(0):'—';
  }
}
function describe(s){
  const c=sim.board[s],parts=['Site ('+(s%SIDE+1)+', '+(Math.floor(s/SIDE)+1)+')'];
  if(c){
    parts.push(CULT[c].name+(sim.hueOn?' line, shade '+sim.hue[s]+'°':''),'Age '+sim.age[s]+(sim.aging?'/'+sim.lifespan(c,sim.gMat[s]):''));
    if(sim.bellyOn)parts.push('Reserve '+(sim.belly[s]/100).toFixed(2)+'/3 turns');
    if(sim.selection)parts.push('Maturity gene '+sim.gMat[s]);
    if(sim.memory)parts.push(sim.prev[s]?'Remembers '+CULT[sim.prev[s]].name:'No earlier culture');
  }else parts.push('Empty');
  const resting=sim.resources&&!c&&!sim.food[s]&&sim.cap[s];
  const wait=resting?Math.max(0,sim.ready[s]-sim.season-1):0;
  const fallow=sim.resources&&sim.forgiveness&&sim.visits[s]&&!c&&sim.food[s]===sim.cap[s];
  if(sim.kinds)parts.push(KIND_NAMES[sim.kind[s]]);
  parts.push('Food '+sim.food[s]+'/'+sim.cap[s],'Uses '+sim.visits[s],(()=>{const n=sim.growStep(s);return 'Regrows +1 every '+n+(n===1?' turn':' turns')})());
  if(!sim.cap[s])parts.push('Barren');
  if(wait)parts.push('Rest remaining '+wait);
  if(fallow)parts.push('Forgiving '+sim.fallow[s]+'/'+(REST+sim.visits[s]));
  return parts.join(' · ');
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
  const W=r.width,H=r.height,L=52,R=96,T=10,B=24;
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
    // s.when: a population column; while it is 0 the line has a gap (a mean age of nobody is not drawn)
    c.strokeStyle=s.color;c.beginPath();let pen=false;
    const at=p=>{if(s.when&&!p[s.when]){pen=false;return}const x=X(p[0]),y=Y(p[s.col]);pen?c.lineTo(x,y):c.moveTo(x,y);pen=true};
    for(let k=0;k<trace.length;k+=stride)at(trace[k]);
    at(last);c.stroke();
  }
  // direct labels at the line ends, nudged apart so they never overlap
  const labels=series.map(s=>({s,y:Y(last[s.col])})).sort((a,b)=>a.y-b.y);
  for(let k=1;k<labels.length;k++)labels[k].y=Math.max(labels[k].y,labels[k-1].y+14);
  const over=labels.length?labels[labels.length-1].y-(T+ph):0;
  if(over>0)for(const l of labels)l.y-=over;
  c.textAlign='left';c.textBaseline='middle';c.fillStyle=INK.text;
  for(const l of labels)c.fillText((l.s.name?l.s.name+' ':'')+(l.s.when&&!last[l.s.when]?'—':fmt(last[l.s.col])),X(last[0])+8,l.y);
  if(sim.turn<timeline.last){
    const x=Math.round(X(sim.turn))+.5;
    c.strokeStyle='#d2f6a8';c.lineWidth=1;c.setLineDash([4,3]);
    c.beginPath();c.moveTo(x,T);c.lineTo(x,T+ph);c.stroke();c.setLineDash([]);
  }
  if(hover!==null){
    const p=trace[hover],x=Math.round(X(p[0]))+.5;
    c.strokeStyle=INK.text;c.lineWidth=1;c.beginPath();c.moveTo(x,T);c.lineTo(x,T+ph);c.stroke();
    for(const s of series){if(s.when&&!p[s.when])continue;c.beginPath();c.arc(X(p[0]),Y(p[s.col]),5,0,7);c.fillStyle=s.color;c.fill();c.lineWidth=2;c.strokeStyle=INK.surface;c.stroke()}
  }
}
// The colour river: one column per turn, one row per 10-degree slice of the colour wheel,
// each slice drawn in its own shade and as bright as its share of the cells.
const riverCanvas=document.createElement('canvas');
function drawRiver(){
  const block=$('riverBlock'),has=trace.some(p=>p[7]);
  block.hidden=!has&&!sim.hueOn;
  $('groupsReading').hidden=!sim.hueOn;
  const last=trace.at(-1);$('groups').textContent=last[7]?colorGroups(last[7]):'—';
  if(block.hidden)return;
  const el=$('riverChart'),g=geometry(el),{c,L,T,pw,ph}=g;
  c.clearRect(0,0,g.W,g.H);
  const cols=Math.max(1,Math.min(trace.length,Math.round(pw))),stride=trace.length/cols;
  // 0 and 360 degrees are the same colour, so the wheel is cut open at its emptiest slice over the whole run
  const use=new Float64Array(BINS);for(const p of trace)if(p[7])for(let b=0;b<BINS;b++)use[b]+=p[7][b];
  let cut=0;for(let b=1;b<BINS;b++)if(use[b]<use[cut])cut=b;
  const row=b=>BINS-1-((b-cut+BINS)%BINS);
  riverCanvas.width=cols;riverCanvas.height=BINS;
  const rc=riverCanvas.getContext('2d'),img=rc.createImageData(cols,BINS);
  for(let x=0;x<cols;x++){
    const p=trace[Math.min(trace.length-1,Math.floor(x*stride))],hist=p[7];if(!hist)continue;
    let total=0,top=0;for(const v of hist){total+=v;if(v>top)top=v}
    if(!total)continue;
    for(let b=0;b<BINS;b++){
      if(!hist[b])continue;
      const k=(row(b)*cols+x)*4,rgb=HUE_RGB[b*10+5],a=Math.sqrt(hist[b]/top);
      img.data[k]=rgb[0];img.data[k+1]=rgb[1];img.data[k+2]=rgb[2];img.data[k+3]=Math.round(40+215*a);
    }
  }
  rc.putImageData(img,0,0);
  c.imageSmoothingEnabled=false;c.drawImage(riverCanvas,L,T,pw,ph);
  c.font='12px system-ui,sans-serif';c.fillStyle=INK.text;c.textAlign='right';c.textBaseline='middle';
  for(const q of [0,90,180,270,360]){const y=T+ph-q/360*ph,d=(cut*10+q)%360;c.fillText(d+'°',L-8,y);c.strokeStyle=INK.grid;c.lineWidth=1;c.beginPath();c.moveTo(L,Math.round(y)+.5);c.lineTo(L+pw,Math.round(y)+.5);c.stroke()}
  c.textBaseline='top';c.textAlign='left';c.fillText('Turn '+g.t0,L,T+ph+7);c.textAlign='right';c.fillText('Turn '+trace.at(-1)[0],L+pw,T+ph+7);
  if(last[7]){c.textAlign='left';c.textBaseline='middle';c.fillText(colorGroups(last[7])+' colour group'+(colorGroups(last[7])===1?'':'s'),L+pw+8,T+10)}
  const tip=$('riverTip');
  if(hover===null||!trace[hover][7]){tip.hidden=true;return}
  const p=trace[hover],hist=p[7],total=hist.reduce((s,v)=>s+v,0);
  const topShades=[...hist].map((v,b)=>[v,b]).filter(([v])=>v).sort((a,b)=>b[0]-a[0]).slice(0,3).map(([v,b])=>b*10+'–'+(b*10+9)+'° '+Math.round(100*v/total)+'%');
  tip.hidden=false;tip.textContent='Turn '+p[0]+' · '+colorGroups(hist)+' colour group'+(colorGroups(hist)===1?'':'s')+(topShades.length?' · '+topShades.join(', '):'');
  const x=g.X(p[0]);tip.style.left=Math.max(4,Math.min(x+12,g.W-tip.offsetWidth-4))+'px';
  c.strokeStyle=INK.text;c.lineWidth=1;c.beginPath();c.moveTo(Math.round(x)+.5,T);c.lineTo(Math.round(x)+.5,T+ph);c.stroke();
}
function activeCultures(){return IDS.filter(c=>trace.some(p=>p[c]>0))}
function drawCharts(){
  const live=activeCultures();
  const peak=trace.reduce((m,p)=>Math.max(m,p[1],p[2],p[3],p[4],p[5]),0);
  plot($('popChart'),live.map(c=>({col:c,color:CULT[c].color,name:CULT[c].name})),niceMax(peak),v=>String(Math.round(v)));
  plot($('foodChart'),[{col:6,color:INK.food}],100,v=>(Number.isInteger(v)?v:v.toFixed(1))+'%');
  const agePeak=trace.reduce((m,p)=>Math.max(m,p[8]||0,p[9]||0,p[10]||0,p[11]||0,p[12]||0),0);
  plot($('ageChart'),live.map(c=>({col:7+c,when:c,color:CULT[c].color,name:CULT[c].name})),niceMax(agePeak),v=>Number.isInteger(v)?String(v):v.toFixed(1));
  for(const [id,text] of [['popTip',p=>'Turn '+p[0]+(live.length?' · ':'')+live.map(c=>CULT[c].name+' '+p[c]).join(' · ')],
                          ['ageTip',p=>'Turn '+p[0]+(live.length?' · Mean age ':'')+live.map(c=>CULT[c].name+' '+(p[c]?(p[7+c]||0).toFixed(1):'—')).join(' · ')],['foodTip',p=>'Turn '+p[0]+' · Food '+p[6].toFixed(1)+'%']]){
    const tip=$(id);
    if(hover===null){tip.hidden=true;continue}
    const g=geometry(tip.previousElementSibling),x=g.X(trace[hover][0]);
    tip.hidden=false;tip.textContent=text(trace[hover]);
    tip.style.left=Math.max(4,Math.min(x+12,g.W-tip.offsetWidth-4))+'px';
  }
  drawRiver();
  chartsDirty=false;
}
function renderTable(){
  const box=$('historyTable');if(!box.parentElement.open)return;
  const live=activeCultures(),n=trace.length,stride=Math.max(1,Math.ceil(n/200));
  const row=p=>'<tr><td>'+p[0]+'</td>'+live.map(c=>'<td>'+p[c]+'</td>').join('')+'<td>'+p[6].toFixed(1)+'%</td></tr>';
  let rows='';for(let k=0;k<n;k+=stride)rows+=row(trace[k]);
  if((n-1)%stride)rows+=row(trace[n-1]);
  box.innerHTML='<table><thead><tr><th>Turn</th>'+live.map(c=>'<th>'+CULT[c].name+'</th>').join('')+'<th>Food</th></tr></thead><tbody>'+rows+'</tbody></table>'+(stride>1?'<p class="note">Every '+stride+'th turn shown.</p>':'');
  tableTime=performance.now();
}
for(const el of [$('popChart'),$('ageChart'),$('foodChart'),$('riverChart')]){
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

// A setting that has no effect while the rule it depends on is off is frozen: shown, kept, not editable.
const RULE_NEEDS={land:'resources'};
const CULTURE_NEEDS={belly:()=>sim.resources,raid:()=>sim.race};
const NEEDS_TEXT={belly:'Endurance needs food: turn off No food to set it.',raid:'Raids need the race: turn off No race to set them.'};
const columnHead={};
for(const th of document.querySelectorAll('.traits thead th')){
  const name=th.textContent.trim();
  if(name.startsWith('Endurance'))columnHead.belly=th; else if(name.startsWith('Lifespan'))columnHead.life=th; else if(name.startsWith('Raids'))columnHead.raid=th;
}
function freeze(el,frozen,holder,why){
  if(el.disabled===frozen)return;
  el.disabled=frozen;holder.classList.toggle('frozen',frozen);
  if(frozen&&why)el.title=why; else el.removeAttribute('title');
}
function syncFrozen(){
  for(const [id,need] of Object.entries(RULE_NEEDS))freeze($(id),!sim[need],$(id).closest('.rule'),'Varied land needs food: turn off No food first.');
  for(const [key,on] of Object.entries(CULTURE_NEEDS)){
    const frozen=!on();
    for(const c of IDS)freeze($(key+c),frozen,$(key+c).closest('td'),NEEDS_TEXT[key]);
    columnHead[key].classList.toggle('frozen',frozen);
  }
}
function draw(){
  drawBoard();
  if(chartsDirty)drawCharts();
  if(!running||performance.now()-tableTime>500)renderTable();
  $('speed').textContent=speed+'×';$('zoom').textContent=zoomLevels[zoomIndex]+'×';$('dims').textContent=SIDE+' × '+SIDE;$('boardSize').value=String(SIDE);
  $('in').disabled=zoomIndex===zoomLevels.length-1;$('out').disabled=zoomIndex===0;
  $('slower').disabled=speed===1;$('faster').disabled=speed===100;
  $('run').textContent=running?'Pause':'Run';
  // Nothing to run on an empty board: Run and Step wait for cells.
  const alive=sim.board.some(Boolean), why=sim.turn?'All cells have died. Restart, go back in Turn history, or draw new cells.':'Draw cells or press Randomize first.';
  $('run').disabled=!alive&&!running;$('step').disabled=!alive;
  for(const id of ['run','step'])if(alive)$(id).removeAttribute('title');else $(id).title=why;
  $('status').textContent=seeking?'Seeking…':running?'Running':alive?'Paused':sim.turn?'All cells died':'Empty board';
  if(!seeking) syncTimeline(sim.turn);
  syncFrozen();
  const white=document.querySelector('[data-tool="5"]').lastChild;white.textContent=sim.hueOn?'White (violet)':'White';
}

// ---------- playback ----------
function pause(){running=false;cancelAnimationFrame(frame)}
function animate(now){
  if(!running)return;
  const deadline=performance.now()+11; let changed=false;
  while(running && now>=due && performance.now()<deadline){
    advance();changed=true;due+=160/speed;
    if(!sim.board.some(Boolean)){pause();break} // everyone died: stop instead of counting empty turns
  }
  due=Math.max(due,now-32);
  if(changed) draw();
  frame=requestAnimationFrame(animate);
}
$('run').onclick=()=>{if(running)pause();else{if(!sim.board.some(Boolean))return;running=true;due=performance.now()+160/speed;frame=requestAnimationFrame(animate)}draw()};
$('step').onclick=()=>{pause();if(sim.board.some(Boolean))advance();draw()};
// A new board size is a new world: an empty board of that size, fresh history.
function setBoardSize(n,quiet){
  pause();sim.resize(n);zoomLevels=zoomChoices();zoomIndex=0;originX=originY=0;selected=null;
  fresh(false);
  if(!quiet)hint('New empty '+SIDE+' × '+SIDE+' board: draw cells or press Randomize.',5000);
}
function snapshot(){sim.turn=0;sim.resetStats();baseline=sim.snapshot();timeline.reset(sim);resetTrace()}
function restart(){
  pause();
  const start=startingPosition();
  if(start!==baseline)baseLayout=null;
  baseline=start;sim.restore(start);timeline.reset(sim);resetTrace();showRules();draw();
}
$('rewind').onclick=restart;
function fresh(random,layout){
  pause();
  if(random){sim.randomize(layout,pool.slice());baseLayout={layout:sim.layout,traits:copyTraits(),pool:pool.slice(),placement:sim.placement}}
  else{sim.clear();baseLayout=null}
  selected=null;moveView((SIDE-span())/2,(SIDE-span())/2);snapshot();draw();
}
$('clear').onclick=()=>fresh(false);
for(let n=MIN_SIDE;n<=MAX_SIDE;n+=10)$('boardSize').add(new Option(n+' × '+n,String(n)));
$('boardSize').value=String(SIDE);
$('boardSize').onchange=e=>setBoardSize(Number(e.target.value));
$('placement').onchange=e=>{sim.placement=e.target.value;fresh(true)};

// Isolate an idea: run one mechanism on its own on a fitting board, everything else off.
let poolBeforeIso=null;
const ISOLATE={
  population:{note:'On: division and crowding (4+ neighbours kill, no food). Off: food, soil, culture change, old age. One culture. Watch: how a colony fills the board and what shapes crowding cuts out.',
    flags:{resources:false,conversion:false,aging:false},cultures:[1],placement:'groups'},
  culture:{note:'On: culture change by majority. Off: division, eating, death, moving. The board starts almost full and mixed. Watch: how five cultures merge into patches and whether any survive at the borders.',
    flags:{dividing:false,eating:false,aging:false,migration:false},cultures:[1,2,3,4,5],fill:0.9},
  soil:{note:'On: eating, soil memory, hunger, moving. Off: division, culture change, old age. One culture of wanderers. Watch the soil: which trails they leave and whether the land recovers.',
    flags:{dividing:false,conversion:false,aging:false},cultures:[2],fill:0.03,soil:true},
  soilpop:{note:'On: division, eating, soil memory, moving. Off: culture change, race. One culture. Watch: growth against the land: boom, exhaustion, what is left.',
    flags:{conversion:false,race:false},cultures:[3],placement:'groups',soil:true},
  hunger:{note:'On: eating, reserve (endurance), hunger, moving; the land does not remember. Off: division, culture change, old age, soil memory. Watch: how long cells last and where they go when food runs out.',
    flags:{dividing:false,conversion:false,aging:false,soilMemory:false},cultures:[4],fill:0.05,soil:true},
  disasters:{note:'On: the full game plus mass and mini tragedies and soil shocks; the first ones come early. Watch: who loses most and how the world recovers.',
    flags:{tragedy:true,mini:true,shock:true},cultures:[1,2,3,4,5],placement:'groups',soil:true,early:true},
};
const ISO_DEFAULT={resources:true,race:true,migration:true,forgiveness:true,bellyOn:true,aging:true,dividing:true,eating:true,conversion:true,soilMemory:true,thrift:true,
  selection:false,gradual:false,memory:false,tragedy:false,mini:false,shock:false,progressive:false,kinds:false};
function setIsolation(mode){
  const m=ISOLATE[mode];
  Object.assign(sim,ISO_DEFAULT,m?m.flags:{});sim.isolate=mode||'';
  $('isolateNote').hidden=!m;$('isolateNote').textContent=m?m.note:'';
  if(m&&m.soil)$('soil').checked=true;
  if(m&&!poolBeforeIso)poolBeforeIso=pool.slice();
  if(m)pool=m.cultures.slice();
  else if(poolBeforeIso){pool=poolBeforeIso;poolBeforeIso=null;}
  sim.placement=m&&m.placement?m.placement:(m?'mixed':sim.placement);$('placement').value=sim.placement;
  fresh(true);
  if(m&&m.fill){ // a fitting board: this share of all sites filled with the chosen cultures
    sim.clear();for(let i=0;i<AREA;i++)if(Math.random()<m.fill)sim.paint(i,m.cultures[Math.floor(Math.random()*m.cultures.length)]);
    baseLayout=null;snapshot();
  }
  if(m&&m.early){sim.nextTragedy=60;sim.nextMini=15;sim.nextShock=30;snapshot();}
  showRules();draw();
}
$('isolate').onchange=e=>setIsolation(e.target.value);
$('random').onclick=()=>fresh(true);
function changeSpeed(up){speed=bound(up?speed*10:speed/10,1,100);due=performance.now()+160/speed;draw()}
$('slower').onclick=()=>changeSpeed(false);$('faster').onclick=()=>changeSpeed(true);

// ---------- rules ----------
for(const [id,key,inv] of CHECKS)$(id).onchange=e=>{
  editHistory({type:'rule',key,value:inv?!e.target.checked:e.target.checked});
  draw();
};
// Restart and shared links use terrain edits up to the displayed turn.
function startingPosition(){
  let ground=null;
  for(const [turn,events] of timeline.decisions){
    if(turn>sim.turn)break;
    for(const event of events){
      if(event.type!=='land')continue;
      if(!ground){
        ground=new Colony();
        ground.food=baseline.food.slice();ground.cap=baseline.cap.slice();
      }
      const pristine=ground.food.every((f,i)=>f===ground.cap[i]);
      ground.setLand(event.seed);
      if(pristine)ground.food.set(ground.cap);
    }
  }
  return ground?{...baseline,food:ground.food,cap:ground.cap,landSeed:ground.landSeed}:baseline;
}
$('land').onchange=e=>{
  editHistory({type:'land',seed:e.target.checked?Math.floor(Math.random()*4294967296):null});
  draw();
};
$('soil').onchange=draw;

// ---------- cultures ----------
const copyTraits=()=>JSON.parse(JSON.stringify(sim.traits));
function options(sel,values,label=String){for(const v of values)sel.add(new Option(label(v),String(v)))}
for(const c of IDS){
  const tr=document.createElement('tr');
  tr.innerHTML='<th></th><td><input type="checkbox" id="pool'+c+'" checked aria-label="Use '+CULT[c].name+' in Randomize"></td>'+
    '<td><select id="min'+c+'" aria-label="'+CULT[c].name+' fastest maturity"></select>–<select id="max'+c+'" aria-label="'+CULT[c].name+' slowest maturity"></select> turns</td>'+
    '<td><select id="belly'+c+'" aria-label="'+CULT[c].name+' endurance"></select></td>'+
    '<td><select id="life'+c+'" aria-label="'+CULT[c].name+' lifespan"></select> turns</td>'+
    '<td><input type="checkbox" id="raid'+c+'" aria-label="'+CULT[c].name+' can take foreign land"></td><td class="now" id="now'+c+'">—</td>';
  tr.firstChild.append(marker(c),' '+CULT[c].name);
  $('cultureRows').append(tr);
  const r=n=>Array.from({length:n},(_,k)=>k);
  options($('min'+c),r(10).map(k=>k+1));options($('max'+c),r(10).map(k=>k+1));
  options($('belly'+c),r(BELLY_MAX+1),v=>(v/10).toFixed(1));options($('life'+c),r(LIFE_MAX).map(k=>k+1));
  for(const k of ['min','max','belly','life','raid'])$(k+c).onchange=()=>readTraits(c,k);
  $('pool'+c).onchange=()=>{
    const next=IDS.filter(k=>$('pool'+k).checked);
    if(!next.length){$('pool'+c).checked=true;hint('Randomize needs at least one culture.',4000);return}
    pool=next;
  };
}
function showTraits(){
  for(const c of IDS){const t=sim.traits[c];$('min'+c).value=t.min;$('max'+c).value=t.max;$('belly'+c).value=t.belly;$('life'+c).value=t.life;$('raid'+c).checked=t.raid}
  for(const c of IDS)$('pool'+c).checked=pool.includes(c);
}
// Every culture gets its own settings at once; each change is recorded in the turn history.
function setCultures(make){
  for(const c of IDS)editHistory({type:'traits',culture:c,value:make(c)});
  showTraits();draw();
}
const pick=(lo,hi)=>lo+Math.floor(Math.random()*(hi-lo+1));
$('randomCultures').onclick=()=>{
  setCultures(()=>{const min=pick(1,8);return {min,max:Math.min(10,min+pick(0,3)),raid:Math.random()<.7,belly:pick(0,BELLY_MAX),life:pick(5,LIFE_MAX)}});
  hint('Each culture now has its own settings: see the Cultures table.',5000);
};
$('resetCultures').onclick=()=>{
  setCultures(()=>({min:3,max:6,raid:true,belly:2,life:15}));
  hint('All cultures are equal again.',4000);
};
function readTraits(c,k){
  let min=Number($('min'+c).value),max=Number($('max'+c).value);
  if(min>max){if(k==='min')max=min;else min=max}
  editHistory({type:'traits',culture:c,value:{min,max,raid:$('raid'+c).checked,belly:Number($('belly'+c).value),life:Number($('life'+c).value)}});
  showTraits();draw();
}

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
    if(sim.paint(selected,Number(tool))){drag.changed=true;drag.cells.push([selected,Number(tool)]);if(tool!=='0'&&sim.resources&&!sim.food[selected])drag.hungry=true}
  }
  drag.last=pt;draw();
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onmousedown=e=>{if(e.button===1)e.preventDefault()};
canvas.onpointerdown=e=>{
  if(drag||seeking)return;const pt=position(e);if(!pt)return;
  const pan=e.button===1||e.button===2;
  if(!pan&&e.button!==0)return;
  if(!pan&&tool==='inspect'){selected=pt[1]*SIDE+pt[0];draw();return}
  drag={id:e.pointerId,pan,last:null,changed:false,cells:[],x:e.clientX,y:e.clientY,ox:originX,oy:originY};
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
  if(drag.changed)handOfGod(drag.cells,drag.hungry);
  canvas.style.cursor='';drag=null;draw();
};
canvas.onkeydown=e=>{
  if(seeking)return;
  const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!d && e.key!==' ' && e.key!=='Enter')return;e.preventDefault();
  if(selected===null)selected=Math.floor(originY+span()/2)*SIDE+Math.floor(originX+span()/2);
  if(d){const x=bound(selected%SIDE+d[0],0,SIDE-1),y=bound(Math.floor(selected/SIDE)+d[1],0,SIDE-1);selected=y*SIDE+x;moveView(Math.min(x,Math.max(originX,x-span()+1)),Math.min(y,Math.max(originY,y-span()+1)))}
  else if(tool!=='inspect'){pause();if(sim.paint(selected,Number(tool)))handOfGod([[selected,Number(tool)]],tool!=='0'&&sim.resources&&!sim.food[selected])}
  draw();
};

// ---------- shareable links ----------
// #r=<rule flags + land>&t=<culture settings>&s=<race seed>[&g=<land seed>] plus either
// l=<layout seed>&lt=<settings at layout time>&p=<Randomize cultures>, or b=<run-length encoded cells>.
const encodeTraits=t=>IDS.map(c=>[t[c].min,t[c].max,t[c].raid?1:0,t[c].belly,t[c].life].join('-')).join('.');
function decodeTraits(text){
  const parts=String(text).split('.').map(p=>p.split('-').map(Number));
  if(parts.length!==5||parts.some(p=>p.length!==5||!p.every(Number.isInteger)||p[0]<1||p[1]>10||p[0]>p[1]||p[3]<0||p[3]>6||p[4]<1||p[4]>200))throw new Error('traits');
  const t={};IDS.forEach((c,k)=>{const p=parts[k];t[c]={min:p[0],max:p[1],raid:!!p[2],belly:Math.min(BELLY_MAX,p[3]),life:Math.min(LIFE_MAX,p[4])}});return t;
}
function encodeBoard(){
  let out='',prev='',run=0;
  const flush=()=>{if(run)out+=(run>1?run:'')+prev};
  for(let i=0;i<AREA;i++){
    const c=baseline.board[i],sym=!c?'.':CULT[c].key+String.fromCharCode(96+bound(baseline.clocks[i],1,10));
    if(sym===prev)run++;else{flush();prev=sym;run=1}
  }
  flush();return out;
}
function decodeBoard(text){
  const cells=[];let i=0,used=0;
  for(const m of String(text).matchAll(/(\d*)(\.|[RBYGW][a-j])/g)){
    used+=m[0].length;
    const n=m[1]?Number(m[1]):1,s=m[2];
    for(let k=0;k<n;k++,i++)if(s!=='.'&&i<AREA)cells.push([i,'RBYGW'.indexOf(s[0])+1,s.charCodeAt(1)-96]);
  }
  if(i!==AREA||used!==String(text).length)throw new Error('board');
  return cells;
}
function linkHash(start){
  const p=new URLSearchParams();
  p.set('r',FLAGS.map(f=>sim[f]?1:0).join('')+(sim.landSeed!==null?1:0));p.set('t',encodeTraits(sim.traits));p.set('s',String(baseline.seed));
  if(start.landSeed!==null)p.set('g',String(start.landSeed));
  if(SIDE!==200)p.set('n',String(SIDE));
  if(sim.memory)p.set('m','1');
  if(sim.tragedy)p.set('x','1');
  if(sim.mini)p.set('y','1');
  if(sim.shock)p.set('z','1');
  if(sim.progressive)p.set('w','1');
  if(sim.kinds)p.set('k','1');
  if(baseLayout && start===baseline){p.set('l',String(baseLayout.layout));p.set('lt',encodeTraits(baseLayout.traits));p.set('p',baseLayout.pool.join(''));p.set('pa',baseLayout.placement)}
  else p.set('b',encodeBoard());
  return p.toString();
}
function applyHash(hash){
  const p=new URLSearchParams(hash.replace(/^#/,''));
  if(!p.has('s')||!(p.has('l')||p.has('b')))return false;
  const size=p.has('n')?Number(p.get('n')):200;
  if(!Number.isInteger(size)||size<MIN_SIDE||size>MAX_SIDE)throw new Error('size');
  if(size!==SIDE)setBoardSize(size,true);
  // r: the current rules (FLAGS then land). Older r links also carried Budding; f links also L-shaped reach (both removed).
  let flags=p.get('r')||p.get('f')||'11110000';const traits=decodeTraits(p.get('t')||encodeTraits(sim.traits)),seed=Number(p.get('s'))>>>0;
  if(p.has('r')?!new RegExp('^[01]{'+(FLAGS.length+1)+','+(FLAGS.length+2)+'}$').test(flags):!/^([01]{8,9}|[01]{11,13})$/.test(flags))throw new Error('flags');
  if(!p.has('r')){
  if(flags.length===8)flags=flags.slice(0,7)+'0'+flags[7]; // links made before New color (colour evolution)
  if(flags.length===9)flags=flags.slice(0,8)+'00'+flags[8]; // links made before Budding and L-shaped reach
  if(flags.length===11)flags=flags.slice(0,10)+'0'+flags[10]; // links made before Wrap edges
  if(flags.length===12)flags=flags.slice(0,11)+'0'+flags[11]; // links made before Gradual culture
  flags=flags.slice(0,9)+flags.slice(10); // drop L-shaped reach
  }
  if(flags.length===FLAGS.length+2)flags=flags.slice(0,8)+flags.slice(9); // drop Budding: division always has both forms
  const cells=p.has('b')?decodeBoard(p.get('b')):null;
  const used=p.has('p')?[...p.get('p')].map(Number):[1,2];
  if(!used.length||used.some(c=>!IDS.includes(c)))throw new Error('pool');
  FLAGS.forEach((f,k)=>{sim[f]=flags[k]==='1'});sim.memory=p.get('m')==='1';sim.tragedy=p.get('x')==='1';sim.mini=p.get('y')==='1';sim.shock=p.get('z')==='1';sim.progressive=p.get('w')==='1';sim.kinds=p.get('k')==='1';sim.placement=p.get('pa')||'mixed';$('placement').value=sim.placement;coreOn(sim);showRules();
  if($('hueRule').hidden){sim.hueOn=false;$('hueOn').checked=false} // New color is hidden for now: links cannot switch it on
  sim.setLand(flags[FLAGS.length]==='1'?Number(p.get('g'))>>>0:null);$('land').checked=sim.landSeed!==null;
  if(cells){
    sim.traits=traits;fresh(false);
    for(const [i,c,k] of cells){sim.board[i]=c;sim.clocks[i]=sim.gMat[i]=k;sim.gBelly[i]=traits[c].belly;sim.belly[i]=0}
  }else{
    sim.traits=decodeTraits(p.get('lt')||encodeTraits(traits));pool=used;
    fresh(true,Number(p.get('l'))>>>0);
  }
  sim.seed=seed;sim.traits=traits;showTraits();snapshot();draw();
  return true;
}
$('share').onclick=async()=>{
  const start=startingPosition(),hash=linkHash(start),url=location.href.split('#')[0]+'#'+hash;
  try{history.replaceState(null,'','#'+hash)}catch(e){}
  const pristine=start.food.every((f,i)=>f===start.cap[i])&&!start.visits.some(Boolean)&&!start.age.some(Boolean);
  const note=(pristine?'':' Soil history and ages are not included.')+(timeline.handTurns().length?' Hand of God changes are not included: the link starts from turn 0.':'');
  try{await navigator.clipboard.writeText(url);hint('Link copied: it opens this starting position, race, land, rules and cultures.'+note,6000)}
  catch(e){hint('Link is in the address bar: copy it from there.'+note,6000)}
};

window.addEventListener('resize',()=>{chartsDirty=true;draw()});window.addEventListener('pagehide',pause);
showTraits();snapshot();hint(tips[tool]+' '+DEFAULT_HINT);
try{if(!applyHash(location.hash))draw()}catch(e){fresh(false);hint('That link could not be read, so the board starts empty.',6000)}

// ---------- info tooltips ----------
// One floating tooltip, positioned next to the hovered or focused i and kept inside the window.
let tipOwner=null;
function showTip(button){
  const tip=$('tooltip');tipOwner=button;
  tip.textContent=button.dataset.tip;tip.hidden=false;
  button.setAttribute('aria-describedby','tooltip');button.setAttribute('aria-expanded','true');
  const r=button.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight,gap=8;
  let left=Math.min(Math.max(8,r.left+r.width/2-w/2),innerWidth-w-8);
  let top=r.bottom+gap; if(top+h>innerHeight-8)top=r.top-h-gap;
  tip.style.left=left+'px';tip.style.top=Math.max(8,top)+'px';
}
function hideTip(){
  if(!tipOwner)return;
  tipOwner.removeAttribute('aria-describedby');tipOwner.setAttribute('aria-expanded','false');
  $('tooltip').hidden=true;tipOwner=null;
}
for(const b of document.querySelectorAll('button.info')){
  b.setAttribute('aria-expanded','false');
  b.addEventListener('mouseenter',()=>showTip(b));b.addEventListener('mouseleave',()=>{if(document.activeElement!==b)hideTip()});
  b.addEventListener('focus',()=>showTip(b));b.addEventListener('blur',hideTip);
  b.addEventListener('click',e=>{e.preventDefault();tipOwner===b?hideTip():showTip(b)});
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip()});
window.addEventListener('scroll',hideTip,{passive:true});
