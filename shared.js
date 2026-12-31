// Logic shared by the phone and the TV: skeleton clean-up, player matching, lava circle.
(function(root){

// ---------- skeletons (normalised landmarks) ----------
const CORE=[0,11,12,13,14,23,24,25,26];
function body(l,aspect){
  const d=(a,b)=>Math.hypot((l[a].x-l[b].x)*aspect,l[a].y-l[b].y);
  const size=Math.max((d(11,23)+d(12,24))/2,d(11,12)*1.4,.03);
  const score=[11,12,23,24].reduce((t,i)=>t+l[i].visibility,0)/4;
  return {l,size,score};
}
// Two results are the SAME person only if their joints sit on top of each other at the same scale.
// Someone standing behind another player is smaller or has joints elsewhere, so is kept.
function samePerson(a,b,aspect){
  if(Math.min(a.size,b.size)/Math.max(a.size,b.size)<.75)return false;
  let sum=0,n=0;
  for(const i of CORE){const p=a.l[i],q=b.l[i];if(p.visibility<.4||q.visibility<.4)continue;sum+=Math.hypot((p.x-q.x)*aspect,p.y-q.y);n++}
  return n>=2&&sum/n<Math.min(a.size,b.size)*.3;
}
function dedupe(all,max,aspect){
  const kept=[];
  const found=all.filter(l=>Math.max(l[11].visibility,l[12].visibility)>=.5).map(l=>body(l,aspect)).sort((a,b)=>b.score-a.score);
  for(const p of found)if(kept.length<max&&!kept.some(k=>samePerson(k,p,aspect)))kept.push(p);
  return kept.map(k=>k.l);
}

// ---------- keeping P1/P2/P3 on the right people ----------
// Picks the best overall pairing. Uses where each player was heading and how big (near) they are,
// so players who cross or overlap don't trade numbers.
function assign(people,slots,now,unit){
  const cost=(p,s)=>{
    // a player covered by someone is remembered longer, and may step out next to whoever covers them
    if(!s.seen||now-s.seen>(s.by?15000:4000))return unit*20+s.i;
    const t=Math.min(.25,(now-s.seen)/1000);
    let d=Math.hypot(s.x+(s.dx||0)*t-p.x,s.y+(s.dy||0)*t-p.y);
    if(s.by)d=Math.min(d,Math.hypot(s.by.x-p.x,s.by.y-p.y)+unit*.02);
    return d+Math.abs(s.size-p.size)*2;
  };
  let best=[],low=Infinity;
  (function go(i,used,sum){
    if(sum>=low)return;
    if(i===people.length){low=sum;best=used.slice();return}
    for(const s of slots)if(!used.includes(s)){used.push(s);go(i+1,used,sum+cost(people[i],s));used.pop()}
  })(0,[],0);
  return best;
}

// Who is covering a player that just vanished? Someone visible, close by sideways and not clearly farther away.
function occluder(lost,visible){
  return visible.filter(f=>Math.abs(f.x-lost.x)<Math.max(f.size,lost.size)*.9&&f.size>lost.size*.85)
    .sort((a,b)=>Math.abs(a.x-lost.x)-Math.abs(b.x-lost.x))[0]||null;
}

// ---------- Floor is Lava circle: fixed in the camera view, so it goes wherever the camera is aimed ----------
// x, y, rx, ry are fractions of the picture; it is flattened so it looks like it lies on the floor
function circle(players,aspect){const rx=.13+.04*(Math.max(1,players)-1);return {x:.5,y:.78,rx,ry:rx*.4*aspect}}
const inCircle=(c,x,y)=>Math.hypot((x-c.x)/c.rx,(y-c.y)/c.ry)<=1.1; // a little leeway

const api={dedupe,assign,occluder,circle,inCircle};
if(typeof module!=='undefined')module.exports=api;else root.Shared=api;
})(this);
