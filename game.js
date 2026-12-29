const c=document.getElementById('c'),g=c.getContext('2d'),join=document.getElementById('join'),msg=document.getElementById('msg');
let W,H;function size(){W=c.width=innerWidth;H=c.height=innerHeight}size();onresize=size;
const COLORS=['#ffd23f','#4cc9f0','#ff70a6'],FRUITS=['🍉','🍊','🍎','🍍','🥝','🍓'];
const slots=[0,1,2].map(i=>({i,seen:0,x:0,y:0,hands:[null,null],vel:[{},{}],trail:[[],[]],score:0}));
let fruits=[],bits=[],state='ready',end=0,spawn=0,last=performance.now();

const peer=new Peer();
peer.on('open',id=>{const u=new URL('phone.html',location.href);u.searchParams.set('id',id);new QRCode(document.getElementById('qr'),{text:u.href,width:512,height:512})});
peer.on('error',e=>{msg.textContent='Connection problem ('+e.type+'). Refresh this page.'});
const cam=document.createElement('video');cam.muted=cam.playsInline=true;
peer.on('call',call=>{call.answer();call.on('stream',s=>{cam.srcObject=s;cam.play().catch(()=>{})})});
const BONES=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
let behind=false,view={x:0,y:0,w:1,h:1};
function fit(){const r=(cam.videoWidth||16)/(cam.videoHeight||9),w=Math.min(W,H*r),h=w/r;view={x:(W-w)/2,y:(H-h)/2,w,h}}
const map=p=>({x:view.x+(behind?p[0]:1-p[0])*view.w,y:view.y+p[1]*view.h,v:p[2]});
function preview(now){
  fit();if(!cam.videoWidth)return;
  g.save();g.translate(behind?view.x:view.x+view.w,view.y);g.scale(behind?1:-1,1);g.drawImage(cam,0,0,view.w,view.h);g.restore();
  g.lineWidth=H*.006;g.lineCap='round';
  for(const s of slots){
    if(now-s.seen>500||!s.s)continue;
    g.strokeStyle=COLORS[s.i];
    for(const [a,b] of BONES){const p=s.s[a],q=s.s[b];if(p.v>.4&&q.v>.4){g.beginPath();g.moveTo(p.x,p.y);g.lineTo(q.x,q.y);g.stroke()}}
  }
}
peer.on('connection',conn=>{
  conn.on('open',()=>join.style.display='none');
  conn.on('data',onPose);
  conn.on('close',()=>{join.style.display='flex';msg.textContent='Phone disconnected. Scan the code again.'});
});

const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function onPose(people){
  const now=performance.now(),free=new Set(slots);
  if(people.length)behind=people[0].back;
  fit();
  for(const p of people.slice(0,3)){
    const l=p.s.map(map),m=mid(l[11],l[12]);let best=null,bd=Infinity;
    for(const s of free){const d=now-s.seen<1500?Math.hypot(s.x-m.x,s.y-m.y):W*2+s.i;if(d<bd){bd=d;best=s}}
    free.delete(best);best.x=m.x;best.y=m.y;best.seen=now;best.s=l;
    const hip=mid(l[23],l[24]),torso=Math.max(Math.hypot(hip.x-m.x,hip.y-m.y),Math.hypot(l[11].x-l[12].x,l[11].y-l[12].y)*1.4,1);
    // small (far away) players get their reach stretched
    const k=Math.max(1,Math.min(2.5,H*.24/torso));
    [[11,13,15,19],[12,14,16,20]].forEach(([si,ei,wi,ii],j)=>{
      const sh=l[si],el=l[ei],o=best.hands[j];
      let raw=l[ii].v>.5?l[ii]:l[wi].v>.5?l[wi]:el.v>.3?{x:el.x+(el.x-sh.x)*.9,y:el.y+(el.y-sh.y)*.9}:null;
      let n;
      if(raw){n={x:sh.x+(raw.x-sh.x)*k,y:sh.y+(raw.y-sh.y)*k,t:now};
        if(o){const a=Math.min(1,.45+Math.hypot(n.x-o.x,n.y-o.y)/(H*.15));n.x=o.x+(n.x-o.x)*a;n.y=o.y+(n.y-o.y)*a}
        best.vel[j]=o?{x:n.x-o.x,y:n.y-o.y}:{x:0,y:0};
      }else if(o&&now-o.t<300){const v=best.vel[j];v.x*=.7;v.y*=.7;n={x:o.x+v.x,y:o.y+v.y,t:o.t}}
      else{best.hands[j]=null;return}
      best.hands[j]=n;best.trail[j].push({x:n.x,y:n.y,t:now});
      if(o&&Math.hypot(n.x-o.x,n.y-o.y)>H*.025)slash(best,o,n);
    });
  }
}

// Floor is Lava: the floor is learned from where feet have actually stood, so any camera angle works
let floor=[],rocks=[],phase='map',until=0,round=0;
const feet=s=>[27,28].map(i=>s.s[i]).filter(p=>p.v>.6);
function hull(pts){
  const p=[...pts].sort((a,b)=>a.x-b.x||a.y-b.y),cr=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const half=l=>{const h=[];for(const q of l){while(h.length>1&&cr(h.at(-2),h.at(-1),q)<=0)h.pop();h.push(q)}h.pop();return h};
  return half(p).concat(half(p.reverse()));
}
function lava(now){
  const live=slots.filter(s=>now-s.seen<500),R=H*Math.max(.07,.12-round*.008);
  if(phase!=='lava')for(const s of live)for(const f of feet(s))if(floor.length<150&&floor.every(q=>Math.hypot(q.x-f.x,q.y-f.y)>H*.04))floor.push({x:f.x,y:f.y});
  if(now>until){
    if(phase!=='warn'&&floor.length>=5){
      phase='warn';until=now+5000;round++;rocks=[];
      const pool=[...floor].sort(()=>Math.random()-.5);
      for(const q of pool)if(rocks.length<Math.max(1,live.length)&&rocks.every(r=>Math.hypot(r.x-q.x,r.y-q.y)>R*2))rocks.push(q);
    }else if(phase==='warn'){
      phase='lava';until=now+2500;
      for(const s of live){const f=feet(s);if(!f.length)continue;
        if(f.some(p=>rocks.some(r=>Math.hypot((p.x-r.x)/R,(p.y-r.y)/(R*.6))<1)))s.score++;
        else bits.push({x:f[0].x,y:f[0].y,vx:0,vy:-H*.3,e:'🔥',life:1})}
    }
  }
  if(phase==='lava'&&floor.length>2){
    g.save();g.beginPath();hull(floor).forEach((p,i)=>i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y));g.closePath();
    rocks.forEach(r=>{g.moveTo(r.x+R,r.y);g.ellipse(r.x,r.y,R,R*.6,0,0,7)});
    g.fillStyle='rgba(255,70,0,.6)';g.fill('evenodd');g.restore();
  }
  if(phase!=='map')for(const r of rocks){g.beginPath();g.ellipse(r.x,r.y,R,R*.6,0,0,7);g.strokeStyle='#7dff6a';g.lineWidth=H*.012;g.stroke()}
  text(phase==='map'?'Walk around to map the floor':phase==='warn'?'Get on a green spot! '+Math.ceil((until-now)/1000):'LAVA!',W/2,H*.3,H*.06);
}

function dist(f,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((f.x-a.x)*dx+(f.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(a.x+t*dx-f.x,a.y+t*dy-f.y)}
function slash(s,a,b){
  if(state!=='play'){
    if(performance.now()<lock)return;
    ['fruit','box','lava'].forEach((m,i)=>{if(state!=='play'&&dist({x:W*(.25+i*.25),y:H*.55},a,b)<H*.09)start(m)});
    return;
  }
  if(game==='lava')return;
  if(game==='box'){if(s.pad&&dist(s.pad,a,b)<H*.09){s.score++;bits.push({x:s.pad.x,y:s.pad.y,vx:0,vy:-H*.3,e:'💥',life:.5});s.pad=null}return}
  for(const f of fruits){
    if(f.dead||dist(f,a,b)>H*.08)continue;
    f.dead=true;s.score=Math.max(0,s.score+(f.bomb?-5:1));
    for(const d of [-1,1])bits.push({x:f.x,y:f.y,vx:f.vx+d*H*.2,vy:-H*.2,e:f.bomb?'💥':f.e,life:.8});
  }
}
let game='fruit',lock=0;
function boxing(now,dt){
  for(const s of slots){
    if(now-s.seen>500){s.pad=s.glove=null;continue}
    if(s.pad&&now>s.pad.until)s.pad=null;
    if(!s.pad){const d=Math.random()<.5?-1:1;s.pad={x:Math.max(W*.05,Math.min(W*.95,s.x+d*H*(.24+Math.random()*.1))),y:Math.max(H*.15,s.y-H*(Math.random()*.25)),until:now+2500}}
    g.beginPath();g.arc(s.pad.x,s.pad.y,H*.07,0,7);g.fillStyle=COLORS[s.i];g.fill();text('🎯',s.pad.x,s.pad.y,H*.08);
    if(!s.glove&&Math.random()<dt/5)s.glove={x:s.x,y:s.y,t:0};
    const v=s.glove;
    if(v){
      v.t+=dt;g.beginPath();g.arc(v.x,v.y,H*.12,0,7);g.strokeStyle='#ff4d4d';g.lineWidth=H*.01;g.stroke();
      text('🥊',v.x,v.y,H*(.05+.12*Math.min(1,v.t/1.4)));text('MOVE!',v.x,v.y-H*.16,H*.05,'#ff4d4d');
      if(v.t>1.4){const hit=Math.abs(s.x-v.x)<H*.12&&Math.abs(s.y-v.y)<H*.15;if(hit)s.score=Math.max(0,s.score-3);bits.push({x:v.x,y:v.y,vx:0,vy:-H*.2,e:hit?'💥':'💨',life:.6});s.glove=null}
    }
  }
}
function start(mode){game=mode;slots.forEach(s=>s.pad=s.glove=null);state='play';fruits=[];floor=[];rocks=[];phase='map';round=0;until=performance.now()+8000;end=performance.now()+60000;slots.forEach(s=>s.score=0)}
addEventListener('keydown',e=>{if(e.key==='Enter'&&state!=='play')start(game)});
addEventListener('keydown',e=>{const m={1:'fruit',2:'box',3:'lava'}[e.key];if(m&&state!=='play')start(m)});

function text(t,x,y,s,col='#fff8e7'){g.font=s+'px "Lilita One",system-ui';g.textAlign='center';g.textBaseline='middle';g.fillStyle=col;g.fillText(t,x,y)}
function loop(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;g.clearRect(0,0,W,H);
  if(state==='play'){
    if(now>end){state='over';fruits=[];lock=now+2500}
    else if(game==='fruit'&&(spawn-=dt)<0){
      const n=Math.max(1,slots.filter(s=>now-s.seen<1500).length);spawn=.9/Math.sqrt(n);
      const x=W*(.15+Math.random()*.7);
      fruits.push({x,y:H*1.05,vx:(W/2-x)*.25+(Math.random()-.5)*W*.1,vy:-H*(1.05+Math.random()*.2),bomb:Math.random()<.15,e:FRUITS[Math.random()*FRUITS.length|0]});
    }
  }
  preview(now);
  if(state==='play'&&game==='lava')lava(now);
  if(state==='play'&&game==='box')boxing(now,dt);
  for(const f of fruits){f.vy+=H*.75*dt;f.x+=f.vx*dt;f.y+=f.vy*dt;text(f.bomb?'💣':f.e,f.x,f.y,H*.11)}
  fruits=fruits.filter(f=>!f.dead&&f.y<H*1.15);
  for(const b of bits){b.life-=dt;b.vy+=H*.9*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;text(b.e,b.x,b.y,H*.07)}
  bits=bits.filter(b=>b.life>0);
  g.lineCap='round';
  for(const s of slots){
    s.trail=s.trail.map(t=>t.filter(p=>now-p.t<180));
    if(now-s.seen>1500)continue;
    g.strokeStyle=g.fillStyle=COLORS[s.i];
    s.trail.forEach((t,k)=>{
      g.lineWidth=H*.015;g.beginPath();t.forEach((p,j)=>j?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y));g.stroke();
      const h=s.hands[k];if(h){g.beginPath();g.arc(h.x,h.y,H*.02,0,7);g.fill()}
    });
  }
  slots.forEach((s,i)=>{if(s.score||now-s.seen<1500)text('P'+(i+1)+'  '+s.score,W*(.15+i*.35),H*.1,H*.06,COLORS[i])});
  if(state==='play')text(Math.ceil((end-now)/1000),W/2,H*.2,H*.07);
  else{
    if(state==='over'){const top=Math.max(...slots.map(s=>s.score)),w=slots.filter(s=>top&&s.score===top).map(s=>'P'+(s.i+1));text(w.length?w.join(' and ')+(w.length>1?' tie!':' wins!'):'Time’s up!',W/2,H*.3,H*.1)}
    ['🍉 Fruit Slash','🥊 Boxing','🌋 Lava'].forEach((t,i)=>{const [e,...n]=t.split(' ');text(e,W*(.25+i*.25),H*.55,H*.15);text(n.join(' '),W*(.25+i*.25),H*.68,H*.05)});text('Swipe an icon to play',W/2,H*.8,H*.04);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
