const c=document.getElementById('c'),g=c.getContext('2d'),join=document.getElementById('join'),msg=document.getElementById('msg');
let W,H;function size(){W=c.width=innerWidth;H=c.height=innerHeight}size();onresize=size;
const COLORS=['#ffd23f','#4cc9f0','#ff70a6'],FRUITS=['🍉','🍊','🍎','🍍','🥝','🍓'];
const slots=[0,1,2].map(i=>({i,seen:0,x:0,y:0,hands:[null,null],trail:[[],[]],score:0}));
let fruits=[],bits=[],state='ready',end=0,spawn=0,last=performance.now();

const peer=new Peer();
peer.on('open',id=>{const u=new URL('phone.html',location.href);u.searchParams.set('id',id);new QRCode(document.getElementById('qr'),{text:u.href,width:512,height:512})});
peer.on('error',e=>{msg.textContent='Connection problem ('+e.type+'). Refresh this page.'});
const cam=document.createElement('video');cam.muted=cam.playsInline=true;
peer.on('call',call=>{call.answer();call.on('stream',s=>{cam.srcObject=s;cam.play().catch(()=>{})})});
const BONES=[[11,12],[11,13],[13,15],[15,19],[12,14],[14,16],[16,20],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
function preview(now){
  if(!cam.videoWidth)return;
  const w=W*.26,h=w*cam.videoHeight/cam.videoWidth,x=W-w-16,y=H-h-16;
  g.save();g.translate(behind?x:x+w,y);g.scale(behind?1:-1,1);g.drawImage(cam,0,0,w,h);
  g.lineWidth=w/120;g.lineCap='round';
  for(const s of slots){
    if(now-s.seen>500||!s.s)continue;
    g.strokeStyle=COLORS[s.i];
    for(const [a,b] of BONES){const p=s.s[a],q=s.s[b];if(p&&q){g.beginPath();g.moveTo(p[0]*w,p[1]*h);g.lineTo(q[0]*w,q[1]*h);g.stroke()}}
  }
  g.restore();
}
peer.on('connection',conn=>{
  conn.on('open',()=>join.style.display='none');
  conn.on('data',onPose);
  conn.on('close',()=>{join.style.display='flex';msg.textContent='Phone disconnected. Scan the code again.'});
});

// mirror the camera and stretch a little so screen edges are reachable
let behind=false;
const map=p=>({x:(((behind?p[0]:1-p[0])-.5)*1.25+.5)*W,y:((p[1]-.5)*1.25+.5)*H});

function onPose(people){
  const now=performance.now(),free=new Set(slots);
  if(people.length)behind=people[0].back;
  for(const p of people.slice(0,3)){
    const m=map(p.b);let best=null,bd=Infinity;
    for(const s of free){const d=now-s.seen<1500?Math.hypot(s.x-m.x,s.y-m.y):W*2+s.i;if(d<bd){bd=d;best=s}}
    free.delete(best);best.x=m.x;best.y=m.y;best.seen=now;best.s=p.s;
    p.h.forEach((h,k)=>{
      if(!h){best.hands[k]=null;return}
      const n=map(h),o=best.hands[k];
      if(o){const a=Math.min(1,.45+Math.hypot(n.x-o.x,n.y-o.y)/(H*.15));n.x=o.x+(n.x-o.x)*a;n.y=o.y+(n.y-o.y)*a}
      best.hands[k]=n;
      best.trail[k].push({...n,t:now});
      if(o&&Math.hypot(n.x-o.x,n.y-o.y)>H*.025)slash(best,o,n);
    });
  }
}

function dist(f,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((f.x-a.x)*dx+(f.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(a.x+t*dx-f.x,a.y+t*dy-f.y)}
function slash(s,a,b){
  if(state!=='play'){
    if(performance.now()<lock)return;
    if(dist({x:W*.35,y:H*.55},a,b)<H*.09)start('fruit');else if(dist({x:W*.65,y:H*.55},a,b)<H*.09)start('box');
    return;
  }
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
function start(mode){game=mode;slots.forEach(s=>s.pad=s.glove=null);state='play';fruits=[];end=performance.now()+60000;slots.forEach(s=>s.score=0)}
addEventListener('keydown',e=>{if(e.key==='Enter'&&state!=='play')start(game)});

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
    text('🍉',W*.35,H*.55,H*.15);text('Fruit Slash',W*.35,H*.68,H*.05);text('🥊',W*.65,H*.55,H*.15);text('Boxing',W*.65,H*.68,H*.05);text('Swipe an icon to play',W/2,H*.8,H*.04);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
