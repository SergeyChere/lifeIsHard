const SIDE = 200;
const AREA = SIDE * SIDE;
const CAPACITY = 10;
const FORGIVE = 20; // turns at full food that erase one return from a site's history
const neighbors = [], axes = [];
for (let i = 0; i < AREA; i++) {
  const x = i % SIDE, y = Math.floor(i / SIDE);
  const at = (x, y) => x >= 0 && y >= 0 && x < SIDE && y < SIDE ? y * SIDE + x : -1;
  neighbors[i] = []; axes[i] = [];
  for (const [dx, dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    const a = at(x+dx,y+dy), b = at(x-dx,y-dy);
    if (a >= 0) neighbors[i].push(a);
    if (b >= 0) neighbors[i].push(b);
    if (a >= 0 && b >= 0) axes[i].push([a,b]);
  }
}
function outcome(color, red, blue) {
  if (red + blue >= 4) return 0;
  const balance = red - blue + (color === 1 ? 1 : -1);
  return balance === 0 ? color : balance > 0 ? 1 : 2;
}
function counts(board) {
  const red = new Uint8Array(AREA), blue = new Uint8Array(AREA);
  for (let i=0; i<AREA; i++) {
    if (!board[i]) continue;
    const total = board[i] === 1 ? red : blue;
    for (const j of neighbors[i]) total[j]++;
  }
  return [red,blue];
}
class Colony {
  constructor() {
    this.race = this.resources = this.migration = this.forgiveness = true;
    this.traits = {1:{min:3,max:6,raid:true}, 2:{min:3,max:6,raid:true}};
    this.clear();
  }
  clear() {
    this.board = new Uint8Array(AREA); this.clocks = new Uint8Array(AREA);
    this.food = new Uint8Array(AREA).fill(CAPACITY);
    this.ready = new Uint32Array(AREA); this.depleted = new Uint8Array(AREA);
    this.visits = new Uint32Array(AREA); this.fallow = new Uint16Array(AREA);
    this.season = this.turn = 0; this.layout = null;
    this.seed = Math.floor(Math.random()*4294967296);
    this.resetStats();
  }
  resetStats() { this.stats = { contested:0, own:0, enemy:0, moved:0 }; }
  mature(c) { const t=this.traits[c]; return t.min+this.roll(t.max-t.min+1); }
  roll(n) {
    this.seed = (Math.imul(this.seed,1664525)+1013904223)>>>0;
    return Math.floor(this.seed/4294967296*n);
  }
  snapshot() {
    const s = {seed:this.seed, season:this.season, turn:this.turn};
    for (const k of ['board','clocks','food','ready','depleted','visits','fallow']) s[k]=this[k].slice();
    return s;
  }
  restore(s) {
    for (const k of Object.keys(s)) this[k]=typeof s[k]==='number'?s[k]:s[k].slice();
    this.resetStats();
  }
  // The whole starting position (layout, density, colors, maturity clocks) follows from one layout seed.
  randomize(layout = Math.floor(Math.random()*4294967296)) {
    this.clear();
    let s = layout >>> 0;
    const random = () => { // mulberry32
      s = (s + 0x6D2B79F5) >>> 0; let t = s;
      t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    this.seed = (layout ^ 0x9E3779B9) >>> 0;
    const low = 0.002, high = 0.65; // log-uniform density: from sparse (~80 cells) to dense
    const density = Math.exp(Math.log(low) + random()*Math.log(high/low));
    for (let i=0;i<AREA;i++) if(random()<density) this.paint(i,1+this.roll(2));
    if (!this.board.some(Boolean)) this.paint(this.roll(AREA),1+this.roll(2));
    this.layout = layout >>> 0;
  }
  leave(i) {
    if (!this.food[i]) {
      this.depleted[i]=1; this.ready[i]=this.season+11+this.visits[i];
    } else this.ready[i]=0;
  }
  paint(i,c) {
    const old=this.board[i];
    if(old===c || (this.resources && c && !old && !this.food[i])) return false;
    if(this.resources && !c) this.leave(i);
    if(this.resources && c && !old && this.depleted[i]) this.visits[i]++;
    this.board[i]=c; this.clocks[i]=c?this.mature(c):0; this.fallow[i]=0;
    return true;
  }
  eligible(i,c,board) {
    if (this.resources && !this.food[i]) return false;
    const o = board[i];
    if (!o) return true;
    if (!this.race) return false;
    return o === c ? !this.resources : this.traits[c].raid; // allies protected with food on; raiding is per color
  }
  division(i,c,board,red,blue) {
    const safe=(a,b,touch)=>{
      if(!this.eligible(a,c,board)) return false;
      let r=red[a]-Number(c===1), u=blue[a]-Number(c===2);
      if(touch) {r+=Number(c===1)-Number(board[b]===1);u+=Number(c===2)-Number(board[b]===2);}
      return outcome(c,r,u)===c;
    };
    const options=axes[i].filter(([a,b])=>safe(a,b,false)&&safe(b,a,false));
    if(!options.length) {
      const group=neighbors[i];
      for(let j=1;j<group.length;j++) for(let k=0;k<j;k++){
        const a=group[k],b=group[j],touch=neighbors[a].includes(b);
        if(safe(a,b,touch)&&safe(b,a,touch)) options.push([a,b]);
      }
    }
    return options.length?options[this.roll(options.length)]:null;
  }
  destination(i,c,board,red,blue) {
    let score=-1, options=[];
    for(const j of neighbors[i]) {
      if(!this.eligible(j,c,board) || outcome(c,red[j]-Number(c===1),blue[j]-Number(c===2))!==c) continue;
      const s=this.food[j]+(!board[j]?CAPACITY+1:0);
      if(s>score){score=s;options=[];}
      if(s===score) options.push(j);
    }
    return options.length?[options[this.roll(options.length)]]:null;
  }
  step() {
    this.resetStats();
    if(this.resources) this.season++;
    const [oldR,oldB]=counts(this.board);
    const next=new Uint8Array(AREA), clocks=new Uint8Array(AREA);
    for(let i=0;i<AREA;i++){
      if(!this.board[i]){
        if(this.resources){
          if(this.food[i]<CAPACITY){ if(this.ready[i]<=this.season) this.food[i]++; this.fallow[i]=0; }
          else if(this.forgiveness && this.visits[i] && ++this.fallow[i]>=FORGIVE){ this.visits[i]--; this.fallow[i]=0; }
        }
        continue;
      }
      this.fallow[i]=0;
      next[i]=outcome(this.board[i],oldR[i],oldB[i]);
      if(next[i]){
        clocks[i]=Math.max(0,this.clocks[i]-1);
        if(this.resources && this.food[i]) this.food[i]--;
      } else if(this.resources) this.leave(i);
    }
    const [red,blue]=counts(next);
    const actions=[], hungry=[], claims=new Uint8Array(AREA), taken=new Uint8Array(AREA);
    for(let i=0;i<AREA;i++){
      const c=next[i]; if(!c)continue;
      let targets=null;
      if(this.resources && !this.food[i]){
        hungry.push(i);
        if(this.migration) targets=this.destination(i,c,next,red,blue);
      } else if(!clocks[i]) targets=this.division(i,c,next,red,blue);
      if(targets){
        actions.push([i,targets]);
        for(const j of targets) if(++claims[j]===2)this.stats.contested++;
      }
    }
    if(this.race) for(let k=actions.length-1;k>0;k--){
      const j=this.roll(k+1);[actions[j],actions[k]]=[actions[k],actions[j]];
    }
    for(const [i,targets] of actions){
      if(taken[i] || targets.some(j=>taken[j] || (!this.race && claims[j]>1))) continue;
      const c=next[i];
      for(const j of targets){
        if(next[j]===c)this.stats.own++;
        else if(next[j])this.stats.enemy++;
        else if(this.resources && this.depleted[j])this.visits[j]++;
        next[j]=c; taken[j]=1;
        clocks[j]=targets.length===1?clocks[i]:this.mature(c);
      }
      if(targets.length===1)this.stats.moved++;
      next[i]=clocks[i]=0;
      if(this.resources)this.leave(i);
    }
    for(const i of hungry) if(next[i]){next[i]=clocks[i]=0;this.leave(i);}
    this.board=next;this.clocks=clocks;this.turn++;
  }
}
