// Logic shared by the phone and the TV: skeleton clean-up, player matching, floor geometry.
(function(root){
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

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

// ---------- furniture: {x0,y0,x1,y1,safe} in normalised image coordinates ----------
const inBox=(b,x,y)=>x>=b.x0&&x<=b.x1&&y>=b.y0&&y<=b.y1;
// feet on top of furniture: inside the box, above its base (below that is floor in front of it)
const onBox=(b,x,y)=>x>=b.x0&&x<=b.x1&&y>=b.y0-.04&&y<=b.y1-(b.y1-b.y0)*.12;
// is much of a tile taken up (or hidden) by furniture?
function blocked(quad,cols,rows,c,r,boxes){
  const m=homography(quad);let n=0;
  for(const i of [.2,.5,.8])for(const j of [.2,.5,.8]){const [x,y]=apply(m,(c+i)/cols,(r+j)/rows);if(boxes.some(b=>inBox(b,x,y)))n++}
  return n>=3;
}

// ---------- floor: four corners [far-left, far-right, near-right, near-left] ----------
const DEFAULT_QUAD=[[.28,.62],[.72,.62],[.95,.96],[.05,.96]];
function homography(q){ // maps the unit square onto the quad
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
  const dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2,sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,den=dx1*dy2-dx2*dy1;
  const g=(sx*dy2-dx2*sy)/den,h=(dx1*sy-sx*dy1)/den;
  return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h,1];
}
function apply(m,u,v){const w=m[6]*u+m[7]*v+m[8];return [(m[0]*u+m[1]*v+m[2])/w,(m[3]*u+m[4]*v+m[5])/w]}
function invert(m){ // adjugate is enough: homographies ignore overall scale
  const [a,b,c,d,e,f,g,h,i]=m,r=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d];
  const det=a*r[0]+b*r[3]+c*r[6];return r.map(v=>v/det);
}
const cellQuad=(m,cols,rows,c,r)=>[apply(m,c/cols,r/rows),apply(m,(c+1)/cols,r/rows),apply(m,(c+1)/cols,(r+1)/rows),apply(m,c/cols,(r+1)/rows)];
// is the image point inside tile (c,r)? pad is a tolerance as a fraction of a tile
function inCell(quad,cols,rows,c,r,x,y,pad=.12){
  const [u,v]=apply(invert(homography(quad)),x,y),gx=u*cols,gy=v*rows;
  return gx>=c-pad&&gx<=c+1+pad&&gy>=r-pad&&gy<=r+1+pad;
}
function convex(q){
  return q.every((a,i)=>{const b=q[(i+1)%4],c=q[(i+2)%4];return (b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])>.002});
}

// ---------- automatic first guess ----------
// Grows a region of floor-like colour up from the bottom of a small RGBA frame, then fits a trapezoid.
// boxes: areas covered by people [x0,y0,x1,y1]; feet: [x,y]; all normalised.
function detectFloor(data,w,h,feet=[],boxes=[]){
  const person=(x,y)=>boxes.some(b=>x/w>=b[0]&&x/w<=b[2]&&y/h>=b[1]&&y/h<=b[3]);
  const dist=(a,r,g,b)=>{const dr=data[a]-r,dg=data[a+1]-g,db=data[a+2]-b,dl=(dr+dg+db)/3;return Math.hypot(dr-dl,dg-dl,db-dl)*1.6+Math.abs(dl)*.6};
  const seen=new Uint8Array(w*h),stack=[];
  let r=0,g=0,b=0,n=0;
  for(let y=Math.floor(h*.86);y<h;y++)for(let x=Math.floor(w*.15);x<w*.85;x++)if(!person(x,y)){const a=(y*w+x)*4;r+=data[a];g+=data[a+1];b+=data[a+2];n++;seen[y*w+x]=1;stack.push(y*w+x)}
  if(n){r/=n;g/=n;b/=n}
  const minY=Math.floor(h*.35),rows=Array.from({length:h},()=>[]);
  while(stack.length){
    const p=stack.pop(),x=p%w,y=(p/w)|0;rows[y].push(x);
    for(const [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
      const q=ny*w+nx,a=q*4;
      if(nx<0||nx>=w||ny<minY||ny>=h||seen[q]||person(nx,ny))continue;
      if(dist(a,data[p*4],data[p*4+1],data[p*4+2])<14&&dist(a,r,g,b)<55){seen[q]=1;stack.push(q)}
    }
  }
  const area=rows.reduce((t,a)=>t+a.length,0)/(w*h);
  let top=rows.findIndex(a=>a.length>w*.18),ok=top>=0&&area>.08&&area<.6;
  let quad=DEFAULT_QUAD.map(p=>p.slice());
  if(ok){
    const band=(a,z)=>{const xs=rows.slice(a,z).flat().sort((i,j)=>i-j);return [xs[Math.floor(xs.length*.02)]/w,(xs[Math.floor(xs.length*.98)]+1)/w]};
    const k=Math.max(2,Math.round(h*.06)),t=band(top,top+k),bt=band(h-k,h),ty=top/h;
    quad=[[t[0],ty],[t[1],ty],[bt[1],.98],[bt[0],.98]];
    ok=convex(quad);if(!ok)quad=DEFAULT_QUAD.map(p=>p.slice());
  }
  // wherever feet are standing is floor: stretch the guess to include them
  for(const [x,y] of feet){
    const far=Math.min(quad[0][1],quad[1][1]);
    if(y<far){quad[0][1]=quad[1][1]=Math.max(.05,y-.02)}
    const t=clamp((y-quad[0][1])/(quad[3][1]-quad[0][1]||1),0,1);
    const left=quad[0][0]+(quad[3][0]-quad[0][0])*t,right=quad[1][0]+(quad[2][0]-quad[1][0])*t;
    if(x<left){const d=left-x+.03;quad[0][0]-=d;quad[3][0]-=d}
    if(x>right){const d=x-right+.03;quad[1][0]+=d;quad[2][0]+=d}
  }
  return {quad:quad.map(p=>[clamp(p[0],0,1),clamp(p[1],0,1)]),ok};
}

const api={dedupe,assign,occluder,inBox,onBox,blocked,DEFAULT_QUAD,homography,apply,invert,cellQuad,inCell,convex,detectFloor};
if(typeof module!=='undefined')module.exports=api;else root.Shared=api;
})(this);
