import {convert,unpack} from './crp.js';
import {World,clamp,dist,heading,delta,roadName} from './world.js';
import {Game} from './sim.js';
import {Renderer} from './render.js';
import {presets,saveViews,viewRanges} from './camera.js';
import {drawMap,mapEvents} from './map.js';

const $=id=>document.getElementById(id);
const template='<!doctype html>'+document.documentElement.outerHTML;
const icons={
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1116 0ZM15 10a3 3 0 11-6 0 3 3 0 016 0',
  clock:'M22 12A10 10 0 112 12a10 10 0 0120 0M12 6v6l4 2',
  sound:'M3 9v6h4l5 4V5L7 9H3M16 9q3 3 0 6M19 5q7 7 0 14',
  mute:'M3 9v6h4l5 4V5L7 9H3M16 9l6 6M22 9l-6 6',
  pause:'M8 5v14h1V5ZM15 5v14h1V5Z',
  close:'M6 6l12 12M6 18 18 6',
  job:'M3 7h18v13H3ZM8 7V4h8v3M3 12q9 4 18 0M12 12v4',
  map:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  load:'M3 15v6h18v-6M12 16V3m-5 5 5-5 5 5',
  car:'M3 11l2-6h14l2 6M3 11h18v7H3zM5 18v2M19 18v2M6 14h2m8 0h2',
  camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 11-8 0 4 4 0 018 0',
  help:'M22 12A10 10 0 112 12a10 10 0 0120 0M9 9a3 3 0 116 0q0 2-3 4v1m0 3v.1',
};
const icon=k=>`<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg></i>`;
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
let g,renderer,open='',lastTime=0,lastUI=0,pressed=new Set(),lastHints='',sound;
const length=d=>d<1000?`${Math.round(d)} m`:`${(d/1000).toFixed(1)} km`;
const point=(a,r)=>`${105+r*Math.sin(a)},${105-r*Math.cos(a)}`;
const arc=t=>`M${point(-1.98,96)} A96 96 0 ${t>.793?1:0} 1 ${point(-1.98+t*3.96,96)}`;
$('backArc').setAttribute('d',arc(1));
$('ticks').innerHTML=Array.from({length:41},(_,i)=>{
  const a=-1.98+i*3.96/40;return `<path d="M${point(a,88)} L${point(a,i%5?84:78)}"/>`;
}).join('');
function key(code,text,display=code.slice(-1)){
  return `<button class="hotkey" data-key="${code}"><kbd>${display}</kbd><span>${text}</span></button>`;
}
function updateHud(){
  const drive=g.mode==='drive',walk=g.mode==='walk',platform=g.mode==='platform',ride=g.mode==='ride';
  const bus=g.mode==='bus',km=Math.round(Math.abs(ride?g.trainSpeed:bus?g.p.v:g.car.v)*3.6);
  $('instruments').hidden=!drive&&!ride&&!bus;$('limit').hidden=ride;
  $('speed').textContent=km;$('gear').textContent=ride?'M'+g.service.service.number:bus?'B'+g.busStop.number:g.car.gear<0?'R':'D';
  $('speedArc').setAttribute('d',arc(clamp(km/180,.013,1)));
  $('limit').textContent=g.road?.seg.limit||40;
  $('cash').textContent=`$${g.money}`;
  const minutes=980+Math.floor(g.time/15);
  $('clock').textContent=`${String(Math.floor(minutes/60)%24).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
  $('notice').hidden=g.until<g.time||!g.note;$('notice').textContent=g.note;
  const {st,range}=g.nearestStation;
  $('street').textContent=platform?g.station.name:ride?g.service.next.name:walk?'On foot':roadName(g.road.seg);
  let keys='',action='',title='',subtitle='';
  if(walk||drive){
    keys=key('controls',drive?'Drive':'Walk','WASD')+key('KeyF',drive?'Exit':'Enter')+key('KeyJ','Jobs')+
         (drive?key('KeyC','Camera'):key('KeyV','Level'))+key('KeyM','Map');
    if(!drive||km<7){
      if(range<39)action=key('KeyE',`<b class="blue">M</b>Enter ${st.name}`);
      if(g.nearbyBuses.length)action+=key('KeyB','Board bus');
    }
    if(g.job){
      const d=dist(g.p,g.job.target);
      title=`${g.job.title}  ·  $${g.job.pay}`;
      if(g.job.kind==='metro')subtitle=`Board at ${g.job.from.name}  ·  ${length(d)}`;
      else{
        const err=delta(g.p.yaw,heading(g.p,g.job.target));
        const first=g.route[0],second=g.route[1];
        let nav=`${err<-.45?'↖':err>.45?'↗':'↑'} ${length(d)} to ${roadName(g.job.seg)}`;
        if(first&&second){
          const a=delta(first.end,second.start);
          if(Math.abs(a)>.4)nav=`${a<0?'Left':'Right'} in ${length(first.rev?g.road.d:first.len-g.road.d)} · ${roadName(second.seg)}`;
        }
        subtitle=d<14?'Stop to complete the job':nav;
      }
    }
  }else if(bus){
    title=`Bus ${g.busStop.number} · ${g.busStop.next.name}`;
    subtitle=g.arrived?`Doors open · ${Math.ceil(g.wait)} s`:`Next stop in ${length(g.bus.remaining)}`;
    keys=key('controls','Fast forward','Shift')+key('KeyC','Camera')+key('KeyM','Map');
    if(g.arrived)action=key('KeyB','Leave bus');
  }else{
    const s=g.service;
    title=`M${s.service.number}  ·  ${s.next.name}`;
    if(platform){
      keys=key('controls','Walk','WASD')+key('KeyQ','Line / direction')+key('KeyF','Street')+key('KeyM','Map');
      action=key('KeyE','Board train');
      subtitle=`${g.station.name} station  ·  ${length(s.route.len)} to next stop`;
    }else{
      keys=key('controls','Fast forward','Shift')+key('KeyM','Map');
      subtitle=g.arrived?`Doors open · ${Math.ceil(g.wait)} s`:`Next stop in ${length(s.route.len-g.travel)}`;
      if(g.arrived)action=key('KeyE','Leave train');
    }
  }
  if(action+keys!==lastHints){$('action').innerHTML=action;$('keys').innerHTML=keys;lastHints=action+keys;}
  $('task').hidden=!title;
  if(title)$('task').innerHTML=`${title}<small>${subtitle}</small>`;
  drawMap($('mini'),g);
}
function close(){
  open='';$('overlay').hidden=true;pressed.clear();lastTime=performance.now();
}
function panel(name) {
  if(!g)return;
  if(open===name)return close();
  releaseLook();
  open=name;pressed.clear();$('overlay').hidden=false;$('overlay').className=name;
  $('eyebrow').textContent=`Streetlevel   /   ${g.world.city.name}`;
  const title={menu:'Paused',map:'City map',jobs:'Jobs',controls:'Controls',convert:'City converter',bus:'Choose a bus',camera:'Driving cameras'}[name];
  $('title').textContent=title;
  const body=$('panel');body.replaceChildren();
  const txt=(text,cls='')=>{const p=document.createElement('p');p.className=cls;p.textContent=text;body.append(p);return p;};
  function row(label,sub,fn,k='car',side=''){
    const b=document.createElement('button');b.className='row';
    b.innerHTML=icon(k)+`<div>${label}<small>${sub}</small></div><strong>${side}</strong>`;
    b.onclick=fn;body.append(b);return b;
  }
  function tools(items){
    const div=document.createElement('div');div.className='tools';body.append(div);
    for(const [label,fn] of items){
      const b=document.createElement('button');b.textContent=label;b.onclick=fn;div.append(b);
    }
  }
  if(name==='menu'){
    row('Resume','Return to the city',close,'car','Esc');
    row('City map','Roads, metro stations and fast travel',()=>panel('map'),'map','M');
    row('Jobs',`${g.jobs} completed · $${g.money} earned`,()=>panel('jobs'),'job','J');
    row('Import a save','Convert a local .crp or export this city',()=>panel('convert'),'load');
    row('Driving cameras','Adjust each view separately',()=>panel('camera'),'camera','C');
    row('Controls','Driving, walking and metro trips',()=>panel('controls'),'help');
    tools([
      ['Steering assist: '+(g.assist?'On':'Off'),e=>{g.assist=!g.assist;e.target.textContent='Steering assist: '+(g.assist?'On':'Off');}],
      ['Graphics: '+(renderer.low?'Eco':'High'),e=>{renderer.quality(!renderer.low);e.target.textContent='Graphics: '+(renderer.low?'Eco':'High');}],
      ['Traffic: '+g.traffic.limit,e=>{g.traffic.limit=({95:150,150:45,45:95})[g.traffic.limit];e.target.textContent='Traffic: '+g.traffic.limit;}]
    ]);
  }else if(name==='camera'){
    const {views}=renderer.rig;
    const tabs=document.createElement('div');tabs.className='tools view-tabs';body.append(tabs);
    const form=document.createElement('div');form.className='view-settings';body.append(form);
    const select=i=>{
      g.view=i;g.cameraReset=true;
      [...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      form.replaceChildren();
      for(const [field,title,min,max,step,unit] of viewRanges(i)){
        const label=document.createElement('label'),slider=document.createElement('input'),value=document.createElement('output');
        Object.assign(slider,{type:'range',min,max,step,value:views[i][field]});
        slider.setAttribute('aria-label',title);
        const display=()=>{value.textContent=`${Number(slider.value)}${unit==='°'?'':' '}${unit}`;};
        slider.oninput=()=>{views[i][field]=Number(slider.value);display();saveViews(views);};
        display();label.append(title,value,slider);form.append(label);
      }
    };
    views.forEach((view,i)=>{
      const b=document.createElement('button');b.textContent=view.name;b.onclick=()=>select(i);tabs.append(b);
    });
    select(g.view);
    txt('Drag with either mouse button to look around. Press V to recenter. Higher smoothing softens changes in road height.');
    tools([['Reset this view',()=>{views[g.view]={...presets[g.view]};saveViews(views);select(g.view);}],
      ['Back',()=>panel('menu')],['Resume',close]]);
  }else if(name==='map'){
    body.innerHTML='<canvas id="big"></canvas><div id="legend">Click a road or metro stop to travel. Drag to pan, scroll to zoom. Travel cancels an active job.</div>';
    const travel=fn=>{g.job=null;g.route=[];fn();close();};
    const fit=mapEvents($('big'),g,travel);
    const items=Object.entries(g.world.starts).filter(([,s])=>s).map(([k,v])=>[k,()=>travel(()=>g.spawn(v))]);
    if(g.world.stations.length)items.push(['Nearest metro',()=>travel(()=>g.quickStation(g.nearestStation.st))]);
    if(g.world.busStops.length)items.push(['Nearest bus',()=>travel(()=>{
      const stop=g.world.busStops.reduce((a,b)=>dist(a.p,g.p)<dist(b.p,g.p)?a:b);
      g.quickBus(stop);
    })]);
    tools([...items,['Fit city',fit]]);
  }else if(name==='bus'){
    txt('Choose a line. Press B at a stop to step off, or stay aboard for the next leg.');
    for(const s of g.nearbyBuses)row(`Bus ${s.number} · ${s.name}`,`Next: ${s.next.name}`,()=>{g.board(s);close();},'map',length(s.len));
  }else if(name==='jobs'){
    if(g.job){
      txt(`${g.job.title} · $${g.job.pay}`);
      row('Continue job','Return to the simulation',close,'job');
      row('Cancel job','You will not receive the fare.',()=>{g.job=null;g.route=[];close();},'close');
    }else{
      txt('Driving jobs start with the passenger or parcel on board. Follow the orange route and stop at the destination.');
      const start=kind=>()=>{g.jobStart(kind);close();};
      if(g.mode==='drive'){
        row('Parcel delivery','A short trip through nearby streets.',start('parcel'),'job');
        row('Taxi fare','Drive a passenger across town.',start('taxi'));
      }else txt('Return to the car to take driving jobs.');
      if(g.nearestStation.st&&['drive','walk'].includes(g.mode))
        row('Metro courier',`Ride from ${g.nearestStation.st.name} to ${g.nearestStation.st.services[0].next.name}.`,start('metro'),'map','$65');
    }
  }else if(name==='controls'){
    for(const [key,description] of [
      ['W / S','Accelerate · hold to brake, then reverse'],['A / D','Steer or turn on foot'],['Space','Hard brake'],['C / V','Cycle cameras · recenter view'],['Left or right drag','Look around · release to hold the view'],['F','Leave or enter car · return to street'],['E','Enter station · board · leave train at a stop'],['Q','Switch platform or direction'],['B','Choose a bus at a stop · leave bus'],['Shift','Run · speed up transit journey'],['R','Recover vehicle'],['M / J / Esc','City map · jobs · pause']
    ])txt(`${key}    —    ${description}`);
    tools([['Back',()=>panel('menu')],['Resume',close]]);
  }else if(name==='convert'){
    const c=g.world.city;
    txt(`${c.source}.crp · ${c.name} · simulation v${c.version} · city format ${c.format}`);
    txt(`${g.world.roads.length.toLocaleString()} roads · ${c.buildings.length.toLocaleString()} building records · ${g.world.lines.length} metro lines`);
    if(c.format>=2){
      txt(`${c.laneCount.toLocaleString()} lane records · ${c.props.length.toLocaleString()} props · ${new Set(c.treeTypes).size} vegetation types`);
      if(c.tmpe?.config)txt(`TM:PE · ${c.tmpe.config.LaneConnections?.length??0} lane connections · ${c.tmpe.config.LaneSpeedLimits?.length??0} speed limits`);
      if(c.zoning?.outOfBounds.length)txt(`${c.zoning.outOfBounds.length} zoning blocks flagged outside map bounds.`);
    }
    for(const warning of c.warnings)txt(warning,'error');
    txt('Open a Cities: Skylines 1 save to build a standalone game. Everything stays in this browser. Tested with save version 121034.');
    row('Choose .crp file','Convert and download a playable HTML file',()=>$('file').click(),'load');
    row('Export city data','Save the decoded network, scenery, traffic and city layers as JSON',()=>download(JSON.stringify(c),c.source+'.city.json','application/json'),'map');
    const status=txt('');
    $('file').onchange=async()=>{
      const file=$('file').files[0];if(!file)return;
      $('file').value='';status.textContent='Reading package…';status.className='';
      try{
        if(file.size>256*1024*1024)throw new Error('This package exceeds the 256 MB browser limit.');
        const pkg=unpack(new Uint8Array(await file.arrayBuffer()));
        const city=convert(pkg),world=new World(city);
        const stream=new Blob([JSON.stringify(city)]).stream().pipeThrough(new CompressionStream('gzip'));
        const data=new Uint8Array(await new Response(stream).arrayBuffer());
        let binary='';
        for(let i=0;i<data.length;i+=16384)binary+=String.fromCharCode(...data.subarray(i,i+16384));
        const html=template.replace($('data').textContent,()=>btoa(binary));
        download(html,file.name.replace(/\.crp$/i,'')+'.html','text/html');
        status.textContent=`${city.name}: ${world.roads.length} roads, ${world.stations.length} platforms. Open the downloaded game to play. ${city.warnings.join(' ')}`;
      }catch(e){status.className='error';status.textContent=e.message;}
    };
  }
}
function download(data,name,type){
  const a=document.createElement('a');a.download=name.replace(/[\\/<>:"|?*]/g,'_');
  a.href=URL.createObjectURL(new Blob([data],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function act(code){
  if(!g)return;
  if(code==='Escape')return open?close():panel('menu');
  if(code==='KeyM'||code==='KeyJ')return panel(code==='KeyM'?'map':'jobs');
  if(code==='controls')return panel('controls');
  if(open==='menu'&&code==='KeyC')return panel('camera');
  if(open)return;
  if(code==='KeyC'&&g.mode==='drive'){
    g.view=(g.view+1)%presets.length;g.cameraReset=true;g.say(`${presets[g.view].name}  ·  V to recenter`,1.6);
  }
  if(code==='KeyC'&&g.mode==='bus'){g.busView=1-g.busView;g.cameraReset=true;}
  if(code==='KeyV')return g.recenter();
  if(code==='KeyB'&&['drive','walk'].includes(g.mode)){
    if(Math.abs(g.car.v)>2)return g.say('Stop to board a bus');
    if(!g.nearbyBuses.length)return g.say('Open the map and choose Nearest bus');
    return panel('bus');
  }
  if(code==='KeyR'){
    if(g.mode!=='drive'){g.job=null;g.route=[];}
    g.reset();
  }
  g.interact(code);
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button');
  if(el?.dataset.panel)panel(el.dataset.panel);
  if(el?.dataset.key)act(el.dataset.key);
  if(e.target===$('overlay'))close();
  el?.blur();
});
$('close').onclick=close;
addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)&&!open)e.preventDefault();
  pressed.add(e.code);if(!e.repeat)act(e.code);
});
addEventListener('keyup',e=>pressed.delete(e.code));
const canvas=$('world');
let pointer=null;
function releaseLook(e){
  if(!pointer||e&&pointer.id!==e.pointerId)return;
  const {id}=pointer;
  pointer=null;g.dragging=false;
  if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
}
function clearInput(){pressed.clear();releaseLook();}
addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput();});
addEventListener('resize',()=>renderer?.resize());
for(const event of ['contextmenu','selectstart','dragstart','auxclick']){
  for(const el of [canvas,$('hud')])el.addEventListener(event,e=>e.preventDefault());
}
canvas.onpointerdown=e=>{
  if(!g||open||pointer||!e.isPrimary||![0,2].includes(e.button))return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  pointer={id:e.pointerId,mask:e.button===2?2:1,x:e.clientX,y:e.clientY};g.dragging=true;
};
canvas.onpointermove=e=>{
  if(!pointer||pointer.id!==e.pointerId)return;
  if(open||!(e.buttons&pointer.mask))return releaseLook(e);
  g.rotateView(e.clientX-pointer.x,e.clientY-pointer.y);
  pointer.x=e.clientX;pointer.y=e.clientY;
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=releaseLook;
$('sound').onclick=async()=>{
  if(!sound){
    const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
    osc.type='sawtooth';filter.type='lowpass';filter.frequency.value=205;
    gain.gain.value=0;osc.connect(filter).connect(gain).connect(ctx.destination);osc.start();
    sound={osc,gain,ctx,on:false};
  }
  await sound.ctx.resume();sound.on=!sound.on;$('sound').innerHTML=icon(sound.on?'sound':'mute');
};
function loop(time){
  const dt=clamp((time-lastTime)/1000,0,.1);lastTime=time;
  if(sound){
    const v=Math.abs(g.car.v),t=sound.ctx.currentTime;
    sound.osc.frequency.setTargetAtTime(38+v*3+Math.max(0,g.car.acc)*4,t,.08);
    sound.gain.gain.setTargetAtTime(sound.on&&!open&&g.mode==='drive'?.036+v*.001:0,t,.06);
  }
  if(open)return;
  const down=(...ks)=>ks.some(k=>pressed.has(k))?1:0;
  const input={turn:down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'),throttle:down('KeyW','ArrowUp')-down('KeyS','ArrowDown'),
    side:down('KeyX')-down('KeyZ'),brake:down('Space'),fast:down('ShiftLeft','ShiftRight')};
  const steps=Math.max(1,Math.ceil(dt*60));
  for(let i=0;i<steps;i++)g.step(dt/steps,input);
  renderer.frame(g,dt);
  if(time-lastUI>72){updateHud();lastUI=time;}
}
async function init(){
  const bytes=Uint8Array.from(atob($('data').textContent.trim()),ch=>ch.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const city=await new Response(stream).json();
  const world=new World(city);
  $('message').textContent=`Building ${city.name}…`;
  // Background tabs may defer animation frames until the tab is focused.
  await new Promise(r=>setTimeout(r,0));
  renderer=new Renderer($('world'),world);
  g=new Game(world);$('city').textContent=city.name;document.title=`${city.name} · Streetlevel`;
  renderer.frame(g,.016);updateHud();
  $('loading').hidden=true;$('hud').hidden=false;
  lastTime=performance.now();renderer.web.setAnimationLoop(loop);
  if(location.hash==='#debug')window.inspectCity={g,renderer};
}
init().catch(err=>{$('message').textContent=err.message;document.querySelector('progress').hidden=true;console.error(err);});
