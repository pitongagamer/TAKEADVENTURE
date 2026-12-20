// A abertura usa as mesmas imagens já decodificadas pela fase.
const title=byId('title-screen'), stage=byId('lineup'), pen=stage.getContext('2d');
pen.imageSmoothingEnabled=false;
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
let activeAt=performance.now(), demo=false, refreshAt=0, leaders=[], lastPaint=0;
function showExtras(){
  const wins=['solo','multi'].flatMap(localRows);
  byId('medals').textContent=[
    isPradoUnlocked()?'★ PRADO LIBERADO':'🔒 PRADO • Assuma o 1º lugar e registre o time. Em empate, vence o menor tempo.',
    (wins.length?'★':'☆')+' Fase concluída',
    (wins.some(r=>r.ms<240000)?'★':'☆')+' Menos de 4 minutos',
    (wins.some(r=>r.mode==='multi')?'★':'☆')+' Vitória em equipe',
    'Conquistas baseadas nos registros deste navegador.'
  ].join('\n\n');
  byId('extras').showModal();
}
async function readBoard(){
  try{
    const response=await fetch('/rooms-online',{cache:'no-store'});
    const rooms=await response.json();
    const n=rooms.reduce((sum,r)=>sum+r.count,0);
    const open=rooms.filter(r=>!r.started&&r.count<5).length;
    byId('online').textContent='● ONLINE   '+n+' EM SALAS  /  '+open+' ABERTAS';
  }catch{byId('online').textContent='○ SERVIDOR INDISPONÍVEL'}
  leaders=await Promise.all(['solo','multi'].map(async mode=>{
    let rows=[];
    try{rows=await (await fetch('/ranking/'+mode,{cache:'no-store'})).json()}catch{}
    const r=sortedRows([...localRows(mode),...(Array.isArray(rows)?rows:[])])[0];
    return r&&'★ '+mode.toUpperCase()+' • '+r.name+' • '+r.score+' PTS • '+clock(r.ms);
  }));
}
function drawPose(img,frames,x,y,h,flip,index,locked=false){
  if(!img||!frames?.length)return;
  const f=frames[index%frames.length],w=h*f.w/f.h;
  pen.save();pen.translate(x,y);pen.scale(flip,1);
  pen.fillStyle='#060519aa';pen.beginPath();pen.ellipse(0,0,h*.34,10,0,0,7);pen.fill();
  if(img===Assets.iupiImg){
    pen.beginPath();pen.arc(0,-h*.57,h*.41,0,Math.PI*2);pen.strokeStyle='#ffcd33';pen.lineWidth=6;pen.stroke();pen.clip();
  }
  if(locked)pen.filter='brightness(0)';
  pen.drawImage(img,f.x,f.y,f.w,f.h,-w/2,-h,w,h);
  pen.restore();
  if(locked){
    pen.fillStyle='#150f26';pen.fillRect(x-52,y-45,104,34);
    pen.fillStyle='#ffda52';pen.font='bold 21px monospace';pen.textAlign='center';pen.fillText('🔒 ???',x,y-20);
  }
}
function cast(t){
  pen.clearRect(0,0,720,400);
  const unlocked=isPradoUnlocked();
  if(demo){
    const round=Math.floor(t/4000),phase=t%4000, boss=round%2;
    const key=HEROES[round%5].fileKey;
    const foe=boss?Assets.bossMap?.[round%6]:Assets.capangasMap?.[round%3];
    const gap=Math.max(0,1-phase/1600)*210+Math.max(0,phase-3100)*.24;
    const tick=Math.floor(t/125),hit=phase>1600&&phase<3100;
    const a=Assets.animations[key];
    drawPose(Assets.sheets[key],hit?a?.attack:a?.walk,298-gap,335,182,1,tick);
    drawPose(boss?Assets.bossesImg:Assets.capangasImg,hit?foe?.hurt:foe?.walk,422+gap,335,boss?225:178,-1,tick);
    if(hit&&tick%3===0){pen.font='bold 80px monospace';pen.fillStyle='#ffe44b';pen.fillText('✦',335,245)}
    return;
  }
  for(const [i,x,y,h] of [[5,643,220,153],[1,97,285,182],[4,546,283,185],[2,199,321,210],[3,437,320,207],[0,316,362,255]]){
    const k=HEROES[i===5&&!unlocked?3:i].fileKey;
    drawPose(Assets.sheets[k],Assets.animations[k]?.idle,x,y,h+Math.sin(t/400+i)*3,x>380?-1:1,0,i===5&&!unlocked);
  }
}
function attract(now){
  if(document.hidden||title.classList.contains('hidden')||byId('extras').open){activeAt=now;return}
  if(Assets.bg[0]&&!byId('street').style.backgroundImage)byId('street').style.backgroundImage='url("'+Assets.bg[0].src+'")';
  if(now>refreshAt){refreshAt=now+20000;readBoard()}
  const messages=['★ DESAFIO • TERMINE EM MENOS DE 4 MIN',...leaders.filter(Boolean)];
  const msg=messages[Math.floor(now/5000)%messages.length];
  if(byId('marquee').textContent!==msg)byId('marquee').textContent=msg;
  const elapsed=now-activeAt-30000;
  demo=elapsed>=0&&readyToPlay()&&!reduceMotion.matches;
  title.classList.toggle('demo',demo);
  byId('cabinet').inert=demo;
  cast(reduceMotion.matches?0:demo?elapsed:now);
}
setInterval(()=>attract(performance.now()),lite?100:66);
function wake(e){
  activeAt=performance.now();
  if(!demo)return;
  if(e.type==='pointerdown'){const suppress=ev=>{ev.preventDefault();ev.stopImmediatePropagation()};window.addEventListener('click',suppress,{once:true,capture:true});setTimeout(()=>window.removeEventListener('click',suppress,true),350)}
  e.preventDefault();e.stopImmediatePropagation();demo=false;title.classList.remove('demo');byId('cabinet').inert=false;cast(activeAt);
}
for(const event of ['keydown','pointerdown'])window.addEventListener(event,wake,true);
byId('extras').onclose=()=>{activeAt=performance.now()};

const pad=byId('touch-controls'),stick=byId('stick'),special=pad.querySelector('.special');
const prefs={size:100,opacity:82,edge:4,lift:4,left:false,classic:!window.PointerEvent,buzz:false};
try{Object.assign(prefs,JSON.parse(localStorage.getItem('ta.pad')))}catch{}
function configure(){
  pad.classList.toggle('lefty',prefs.left);
  pad.classList.toggle('classic',prefs.classic);
  pad.style.setProperty('--scale',prefs.size/100);
  pad.style.setProperty('--edge',prefs.edge+'vw');
  pad.style.setProperty('--lift',prefs.lift+'dvh');
  pad.style.opacity=prefs.opacity/100;
  try{localStorage.setItem('ta.pad',JSON.stringify(prefs))}catch{}
}
configure();
for(const [k,label,min,max] of [['size','Tamanho',85,125],['opacity','Opacidade',30,100],['edge','Distância lateral',1,12],['lift','Altura',1,22],['left','Canhoto'],['classic','Direcional clássico'],['buzz','Vibração'],['lite','Modo leve • recarrega ao voltar']]){
  const row=document.createElement('label'),input=document.createElement('input');
  row.className='config-row';row.textContent=label;
  if(min){input.type='range';input.min=min;input.max=max;input.value=prefs[k]}
  else{input.type='checkbox';input.checked=k==='lite'?lite:prefs[k]}
  if(k==='buzz'&&!navigator.vibrate)continue;
  input.id='opt-'+k;
  input.oninput=()=>{if(k!=='lite'){prefs[k]=min?+input.value:input.checked;configure()}};
  row.append(input);byId('prefs').append(row);
}
byId('btn-back-title').addEventListener('click',()=>{
  if(byId('opt-lite').checked===lite)return;
  try{localStorage.setItem('ta.lite',String(!lite));location.replace(location.pathname)}catch{}
});
window.tapFeedback=()=>{if(prefs.buzz)navigator.vibrate?.(14)};
let finger=null;
function tilt(x,y){
  const d=Math.hypot(x,y),m=Math.max(1,d);
  stick.firstElementChild.style.transform='translate('+x/m*68+'%,'+y/m*68+'%)';
  const vals=[-x,x,-y,y].map(v=>d>.16&&v>d*.38268);
  let changed=false;
  ['KeyA','KeyD','KeyW','KeyS'].forEach((k,i)=>{if(!!Keys[k]!==vals[i]){Keys[k]=vals[i];changed=true}});
  if(changed)SocketMP.emitInput(Keys);
}
function steer(e){
  if(e.pointerId!==finger)return;
  const r=stick.getBoundingClientRect();
  tilt(2*(e.clientX-r.left)/r.width-1,2*(e.clientY-r.top)/r.height-1);
}
window.resetStick=()=>{if(finger!==null){finger=null;tilt(0,0)}};
stick.onpointerdown=e=>{
  if(!Game.running||finger!==null)return;
  e.preventDefault();finger=e.pointerId;stick.setPointerCapture(finger);steer(e);
};
stick.onpointermove=steer;
stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{if(e.pointerId===finger)window.resetStick()};
pad.oncontextmenu=e=>e.preventDefault();
window.refreshPad=()=>{
  const me=gameMode==='2p'?Game.players.find(p=>p.socketId===SocketMP.myId):Game.players[0];
  special.classList.toggle('charged',!!me&&me.sp>=100);
  byId('btn-touch-enter').classList.toggle('hidden',!Game.santanderUnlocked||!Game.players.some(p=>p.lives>0&&Math.abs(p.x-DOOR_X)<=135&&p.y<=445));
};
const popup=byId('break');
byId('pause').onclick=()=>{
  if(!Game.running)return;
  resetControls();paused=gameMode==='1p';
  byId('break-title').textContent=paused?'PAUSA • O TEMPO CONTINUA':'ONLINE • A PARTIDA CONTINUA';
  popup.showModal();
};
popup.onclose=()=>{paused=false;lastFrame=null;resetControls()};
byId('resume').onclick=()=>popup.close();
byId('fullscreen').hidden=!document.fullscreenEnabled;
byId('fullscreen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}
};
byId('quit').onclick=()=>{
  popup.close();paused=false;Game.running=false;cancelAnimationFrame(frameId);applyTouchVisibility();byId('btn-restart').click();
};
setInterval(()=>{
  byId('pause').hidden=!Game.running;
  if(!Game.running&&popup.open)popup.close();
},200);
try{
  const mode=localStorage.getItem('ta.touch');
  if(TOUCH_MODES.includes(mode))byId('cfg-touch').textContent=Settings.touchMode=mode;
}catch{}
byId('cfg-touch').addEventListener('click',()=>{try{localStorage.setItem('ta.touch',Settings.touchMode)}catch{}});
menuButtons.forEach((button,i)=>button.addEventListener('focus',()=>{menuIndex=i;updateMenuSelection()}));
