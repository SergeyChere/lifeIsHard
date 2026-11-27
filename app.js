'use strict';
const sim=new Colony();
const $=id=>document.getElementById(id);
const canvas=$('board'), ctx=canvas.getContext('2d');
const zoomLevels=[1,2,4,10,20];
let originX=0,originY=0,zoomIndex=0, tool='1', selected=null, drag=null;
let baseline=sim.snapshot(), running=false, speed=1, frame=0, due=0;
const span=()=>SIDE/zoomLevels[zoomIndex];
const bound=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
function moveView(x,y){
  originX=bound(Math.round(x),0,SIDE-span()); originY=bound(Math.round(y),0,SIDE-span());
}
function draw(){
  const pixels=Math.max(1,Math.round(canvas.getBoundingClientRect().width*Math.min(devicePixelRatio||1,2)));
  if(canvas.width!==pixels||canvas.height!==pixels)canvas.width=canvas.height=pixels;
  const count=span(), unit=pixels/count;
  ctx.fillStyle='#000';ctx.fillRect(0,0,pixels,pixels);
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
    ctx.fillStyle=c===1?'#ff605c':'#519fff';
    if(c===1 || unit<4)ctx.fillRect(px+.08*unit,py+.08*unit,unit*.84,unit*.84);
    else{ctx.beginPath();ctx.moveTo(px+unit/2,py);ctx.lineTo(px+unit,py+unit/2);ctx.lineTo(px+unit/2,py+unit);ctx.lineTo(px,py+unit/2);ctx.closePath();ctx.fill()}
  }
  if(selected!==null){
    const x=selected%SIDE-originX,y=Math.floor(selected/SIDE)-originY;
    ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(x*unit+.5,y*unit+.5,unit-1,unit-1);
    const wait=sim.resources&&!sim.board[selected]&&!sim.food[selected]?Math.max(0,sim.ready[selected]-sim.season-1):0;
    $('detail').textContent='Site ('+(selected%SIDE+1)+', '+(Math.floor(selected/SIDE)+1)+') · '+['Empty','Red','Blue'][sim.board[selected]]+' · Food '+sim.food[selected]+'/10 · Returns '+sim.visits[selected]+' · Exhaustion delay '+(10+sim.visits[selected])+' turns'+(wait?' · Rest remaining '+wait:'');
  }else $('detail').textContent='Select Inspect and tap a site to see its food and recovery history.';
  $('red').textContent=red;$('blue').textContent=blue;$('turn').textContent=sim.turn;
  for(const key of Object.keys(sim.stats))$(key).textContent=sim.stats[key];
  $('speed').textContent=speed+'×';$('zoom').textContent=zoomLevels[zoomIndex]+'×';
  $('in').disabled=zoomIndex===zoomLevels.length-1;$('out').disabled=zoomIndex===0;
  $('slower').disabled=speed===1;$('faster').disabled=speed===100;
  $('run').textContent=running?'Pause':'Run';$('status').textContent=running?'Running':'Paused';
}
function pause(){running=false;cancelAnimationFrame(frame)}
function animate(now){
  if(!running)return;
  const deadline=performance.now()+11; let changed=false;
  while(running && now>=due && performance.now()<deadline){sim.step();changed=true;due+=160/speed}
  due=Math.max(due,now-32);
  if(changed) draw();
  frame=requestAnimationFrame(animate);
}
$('run').onclick=()=>{if(running)pause();else{running=true;due=performance.now()+160/speed;frame=requestAnimationFrame(animate)}draw()};
$('step').onclick=()=>{pause();sim.step();draw()};
function snapshot(){sim.turn=0;sim.resetStats();baseline=sim.snapshot()}
function restart(){pause();sim.restore(baseline);draw()}
$('rewind').onclick=restart;
$('reroll').onclick=()=>{baseline.seed=Math.floor(Math.random()*4294967296);restart()};
function fresh(random){
  pause();if(random)sim.randomize();else sim.clear();selected=null;moveView((SIDE-span())/2,(SIDE-span())/2);snapshot();draw();
}
$('clear').onclick=()=>fresh(false);$('random').onclick=()=>fresh(true);
for(const id of ['resources','race','migration'])$(id).onchange=e=>{
  sim[id]=e.target.checked;
  if(id==='resources'&&sim.resources)for(let i=0;i<AREA;i++)if(sim.board[i])sim.ready[i]=0;
  draw();
};
function changeSpeed(up){speed=bound(up?speed*10:speed/10,1,100);due=performance.now()+160/speed;draw()}
$('slower').onclick=()=>changeSpeed(false);$('faster').onclick=()=>changeSpeed(true);
function zoom(delta){
  const x=selected===null?originX+span()/2:selected%SIDE;
  const y=selected===null?originY+span()/2:Math.floor(selected/SIDE);
  zoomIndex=bound(zoomIndex+delta,0,zoomLevels.length-1);moveView(x-span()/2,y-span()/2);draw();
}
$('in').onclick=()=>zoom(1);$('out').onclick=()=>zoom(-1);
const tips={'1':'Drag to paint red cells.','2':'Drag to paint blue cells.','0':'Drag to erase cells.',inspect:'Tap a site to follow its food supply.',pan:'Zoom in, then drag to move around the board.'};
for(const b of document.querySelectorAll('[data-tool]')){
  b.onclick=()=>{tool=b.dataset.tool;for(const other of document.querySelectorAll('[data-tool]'))other.setAttribute('aria-pressed',String(other===b));$('hint').textContent=tips[tool];canvas.style.cursor=tool==='pan'?'grab':'crosshair'};
}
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
canvas.onpointerdown=e=>{
  if(drag||e.button!==0)return;const pt=position(e);if(!pt)return;
  if(tool==='inspect'){selected=pt[1]*SIDE+pt[0];draw();return}
  drag={id:e.pointerId,last:null,changed:false,x:e.clientX,y:e.clientY,ox:originX,oy:originY};
  canvas.setPointerCapture(e.pointerId);
  if(tool!=='pan'){pause();paintTo(pt)}
};
canvas.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(tool==='pan'){const ratio=span()/canvas.getBoundingClientRect().width;moveView(drag.ox+(drag.x-e.clientX)*ratio,drag.oy+(drag.y-e.clientY)*ratio);selected=null;draw()}
  else paintTo(position(e));
};
canvas.onlostpointercapture=e=>{if(drag&&drag.id===e.pointerId){if(drag.changed)snapshot();drag=null;draw()}};
canvas.onkeydown=e=>{
  const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!d && e.key!==' ' && e.key!=='Enter')return;e.preventDefault();
  if(selected===null)selected=Math.floor(originY+span()/2)*SIDE+Math.floor(originX+span()/2);
  if(d){const x=bound(selected%SIDE+d[0],0,SIDE-1),y=bound(Math.floor(selected/SIDE)+d[1],0,SIDE-1);selected=y*SIDE+x;moveView(Math.min(x,Math.max(originX,x-span()+1)),Math.min(y,Math.max(originY,y-span()+1)))}
  else if(['0','1','2'].includes(tool)){pause();if(sim.paint(selected,Number(tool)))snapshot()}
  draw();
};
window.addEventListener('resize',draw);window.addEventListener('pagehide',pause);
draw();
