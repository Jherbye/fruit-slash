const c=document.getElementById('c'),g=c.getContext('2d'),join=document.getElementById('join'),msg=document.getElementById('msg');
let W,H;function size(){W=c.width=innerWidth;H=c.height=innerHeight}size();onresize=size;
const COLORS=['#ffd23f','#4cc9f0','#ff70a6'],FRUITS=['🍉','🍊','🍎','🍍','🥝','🍓'];
const slots=[0,1,2].map(i=>({i,by:null,seen:0,x:0,y:0,dx:0,dy:0,size:0,foot:null,hands:[null,null],vel:[{},{}],trail:[[],[]],score:0}));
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
let phone=null,floor=null,editing=false,sent='';
peer.on('connection',conn=>{
  conn.on('open',()=>{phone=conn;sent='';join.style.display='none'});
  conn.on('data',m=>{
    if(m.t==='pose')onPose(m.people);
    else if(m.t==='floor'){floor=m.floor;editing=m.editing}
    else if(m.t==='start'&&state!=='play'&&state!=='countdown')start(m.game);
    else if(m.t==='stop'){state='ready';fruits=[]}
  });
  conn.on('close',()=>{if(phone!==conn)return;phone=null;floor=null;editing=false;state='ready';fruits=[];join.style.display='flex';msg.textContent='Phone disconnected. Scan the code again.'});
});
// tell the phone which screen to show
function report(){const k=state+game;if(phone?.open&&k!==sent){sent=k;phone.send({t:'state',state,game})}}

const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function onPose(people){
  const now=performance.now();
  if(people.length)behind=people[0].back;
  fit();
  const found=people.slice(0,3).map(p=>{
    const l=p.s.map(map),m=mid(l[11],l[12]),hip=mid(l[23],l[24]);
    const size=Math.max(Math.hypot(hip.x-m.x,hip.y-m.y),Math.hypot(l[11].x-l[12].x,l[11].y-l[12].y)*1.4,1);
    return {raw:p.s,l,x:m.x,y:m.y,size};
  });
  const owners=Shared.assign(found,slots,now,W);
  found.forEach((p,n)=>{
    const best=owners[n],l=p.l,gap=(now-best.seen)/1000;
    if(gap>.3){best.hands=[null,null];best.trail=[[],[]];best.dx=best.dy=0;if(gap>4)best.foot=null}
    else if(gap>0){best.dx=(p.x-best.x)/gap;best.dy=(p.y-best.y)/gap}
    Object.assign(best,{by:null,x:p.x,y:p.y,size:p.size,seen:now,s:l});
    // remember where the feet were: they are often hidden when players stand behind each other
    const feet=[27,28,29,30,31,32].filter(i=>p.raw[i][2]>.5&&p.raw[i][1]<1).map(i=>[p.raw[i][0],p.raw[i][1]]);
    if(feet.length)best.foot={pts:feet,t:now};
    // small (far away) players get their reach stretched
    const k=Math.max(1,Math.min(2.5,H*.24/p.size));
    [[11,13,15,19],[12,14,16,20]].forEach(([si,ei,wi,ii],j)=>{
      const sh=l[si],el=l[ei],o=best.hands[j];
      let raw=l[ii].v>.5?l[ii]:l[wi].v>.4?l[wi]:el.v>.4?{x:el.x+(el.x-sh.x)*.9,y:el.y+(el.y-sh.y)*.9}:null;
      let n;
      if(raw){n={x:sh.x+(raw.x-sh.x)*k,y:sh.y+(raw.y-sh.y)*k,t:now};
        if(o){const a=Math.min(1,.45+Math.hypot(n.x-o.x,n.y-o.y)/(H*.15));n.x=o.x+(n.x-o.x)*a;n.y=o.y+(n.y-o.y)*a}
        best.vel[j]=o?{x:n.x-o.x,y:n.y-o.y}:{x:0,y:0};
      }else if(o&&now-o.t<300){const v=best.vel[j];v.x*=.7;v.y*=.7;n={x:o.x+v.x,y:o.y+v.y,t:o.t}}
      else{best.hands[j]=null;return}
      best.hands[j]=n;best.trail[j].push({x:n.x,y:n.y,t:now});
      // a huge one-frame jump is a tracking glitch, not a swipe
      const moved=o?Math.hypot(n.x-o.x,n.y-o.y):0;
      if(moved>H*.025&&moved<H*.45)slash(best,o,n);
    });
  });
  // a player who vanished next to someone else is probably behind them
  const visible=slots.filter(s=>s.seen===now);
  for(const s of slots){
    if(!s.seen||s.seen===now)continue;
    if(!s.by&&now-s.seen<600)s.by=Shared.occluder(s,visible);
    else if(s.by&&now-s.seen>15000)s.by=null;
  }
}

// Floor is Lava: tiles on the floor area that was set up on the phone
let tiles=[],phase='ready',until=0,round=0;
function tilePath(c,r){
  Shared.cellQuad(Shared.homography(floor.quad),floor.cols,floor.rows,c,r).forEach((q,i)=>{const p=map(q);i?g.lineTo(p.x,p.y):g.moveTo(p.x,p.y)});
  g.closePath();
}
function furniture(){
  for(const b of floor.boxes||[]){
    const p=map([b.x0,b.y0]),q=map([b.x1,b.y1]),x=Math.min(p.x,q.x),w=Math.abs(q.x-p.x);
    g.strokeStyle=b.safe?'#7dff6a':'#ff4d4d';g.lineWidth=H*.008;g.strokeRect(x,p.y,w,q.y-p.y);
    text(b.safe?'🛋️ Safe':'⛔ Keep off',x+w/2,p.y+H*.03,H*.035);
  }
}
function grid(fill){
  for(let r=0;r<floor.rows;r++)for(let c=0;c<floor.cols;c++){
    const safe=tiles.some(t=>t.c===c&&t.r===r);
    g.beginPath();tilePath(c,r);
    const f=fill(safe);if(f){g.fillStyle=f;g.fill()}
    g.strokeStyle=safe?'#7dff6a':'rgba(255,248,231,.55)';g.lineWidth=H*(safe?.012:.003);g.stroke();
  }
}
function lava(now){
  if(!floor)return;
  const playing=slots.filter(s=>now-s.seen<1500);
  if(now>until){
    if(phase!=='warn'){
      phase='warn';until=now+Math.max(3000,5500-round*300);round++;
      const all=[];for(let r=0;r<floor.rows;r++)for(let c=0;c<floor.cols;c++)all.push({c,r});
      // never ask anyone to stand where the sofa is
      const free=all.filter(t=>!Shared.blocked(floor.quad,floor.cols,floor.rows,t.c,t.r,floor.boxes||[]));
      tiles=(free.length?free:all).sort(()=>Math.random()-.5).slice(0,Math.max(1,playing.length));
    }else{
      phase='lava';until=now+2500;
      for(const s of playing){
        if(!s.foot||now-s.foot.t>2500)continue; // feet never seen lately: no point, no penalty
        const safe=s.foot.pts.some(([x,y])=>(floor.boxes||[]).some(b=>b.safe&&Shared.onBox(b,x,y))||
          tiles.some(t=>Shared.inCell(floor.quad,floor.cols,floor.rows,t.c,t.r,x,y)));
        const at=map(s.foot.pts[0]);
        if(safe)s.score++;
        bits.push({x:at.x,y:at.y,vx:0,vy:-H*.3,e:safe?'✅':'🔥',life:1});
      }
    }
  }
  grid(safe=>safe?'rgba(125,255,106,.35)':phase==='lava'?'rgba(255,70,0,.6)':null);
  furniture();
  // dots show where the game thinks each player is standing
  for(const s of playing)if(s.foot)for(const q of s.foot.pts){const p=map(q);g.beginPath();g.arc(p.x,p.y,H*.008,0,7);g.fillStyle=COLORS[s.i];g.fill()}
  text(phase==='warn'?((floor.boxes||[]).some(b=>b.safe)?'Get on a green tile or the sofa! ':'Get on a green tile! ')+Math.ceil((until-now)/1000):phase==='lava'?'LAVA!':'Get ready!',W/2,H*.3,H*.06);
}

function dist(f,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((f.x-a.x)*dx+(f.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(a.x+t*dx-f.x,a.y+t*dy-f.y)}
function slash(s,a,b){
  if(state!=='play')return;
  if(game==='lava')return;
  if(game==='box'){if(s.pad&&dist(s.pad,a,b)<H*.09){s.score++;bits.push({x:s.pad.x,y:s.pad.y,vx:0,vy:-H*.3,e:'💥',life:.5});s.pad=null}return}
  for(const f of fruits){
    if(f.dead||dist(f,a,b)>H*.08)continue;
    f.dead=true;s.score=Math.max(0,s.score+(f.bomb?-5:1));
    for(const d of [-1,1])bits.push({x:f.x,y:f.y,vx:f.vx+d*H*.2,vy:-H*.2,e:f.bomb?'💥':f.e,life:.8});
  }
}
let game='fruit';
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
function start(mode){
  if(mode==='lava'&&!floor)return;
  game=mode;editing=false;slots.forEach(s=>{s.pad=s.glove=null;s.score=0});fruits=[];tiles=[];round=0;
  state='countdown';end=performance.now()+5000; // time to walk back from the phone
}
function begin(now){state='play';phase='ready';until=now+1000;end=now+60000}
addEventListener('keydown',e=>{if(state==='play'||state==='countdown')return;const m={Enter:game,1:'fruit',2:'box',3:'lava'}[e.key];if(m)start(m)});

function text(t,x,y,s,col='#fff8e7'){g.font=s+'px "Lilita One",system-ui';g.textAlign='center';g.textBaseline='middle';g.fillStyle=col;g.fillText(t,x,y)}
function loop(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;g.clearRect(0,0,W,H);
  if(state==='countdown'&&now>end)begin(now);
  if(state==='play'){
    if(now>end){state='over';fruits=[]}
    else if(game==='fruit'&&(spawn-=dt)<0){
      const n=Math.max(1,slots.filter(s=>now-s.seen<1500).length);spawn=.9/Math.sqrt(n);
      const x=W*(.15+Math.random()*.7);
      fruits.push({x,y:H*1.05,vx:(W/2-x)*.25+(Math.random()-.5)*W*.1,vy:-H*(1.05+Math.random()*.2),bomb:Math.random()<.15,e:FRUITS[Math.random()*FRUITS.length|0]});
    }
  }
  preview(now);
  if(editing&&floor){tiles=[];grid(()=>null);furniture()}
  if(state==='play'&&game==='lava')lava(now);
  if(state==='play'&&game==='box')boxing(now,dt);
  for(const f of fruits){f.vy+=H*.75*dt;f.x+=f.vx*dt;f.y+=f.vy*dt;text(f.bomb?'💣':f.e,f.x,f.y,H*.11)}
  fruits=fruits.filter(f=>!f.dead&&f.y<H*1.15);
  for(const b of bits){b.life-=dt;b.vy+=H*.9*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;text(b.e,b.x,b.y,H*.07)}
  bits=bits.filter(b=>b.life>0);
  for(const s of slots)if(s.by&&now-s.seen>400&&now-s.seen<15000)text('P'+(s.i+1)+' is behind P'+(s.by.i+1),s.by.x,Math.max(H*.15,s.by.y-s.by.size*1.3),H*.035,COLORS[s.i]);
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
  else if(state==='countdown'){text('Get ready!',W/2,H*.35,H*.09);text(Math.max(1,Math.ceil((end-now)/1000)),W/2,H*.52,H*.18)}
  else if(editing)text('Setting up the floor on the phone',W/2,H*.3,H*.05);
  else{
    if(state==='over'){const top=Math.max(...slots.map(s=>s.score)),w=slots.filter(s=>top&&s.score===top).map(s=>'P'+(s.i+1));text(w.length?w.join(' and ')+(w.length>1?' tie!':' wins!'):'Time’s up!',W/2,H*.3,H*.1)}
    text('🍉 Fruit Slash   🥊 Boxing   🌋 Lava',W/2,H*.62,H*.06);text('Pick a game on the phone',W/2,H*.75,H*.045);
  }
  report();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
