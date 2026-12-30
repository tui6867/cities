import {clamp,dist} from './world.js';
export function drawMap(canvas,g,big=false,center=g.p,zoom=1){
  const ctx=canvas.getContext('2d'),W=canvas.width,H=canvas.height;
  const scale=big?Math.min(W/5550,H/3700)*zoom:1.32;
  const y=big?H*.5:H*.62;
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#24323c';ctx.fillRect(0,0,W,H);
  ctx.save();ctx.translate(W/2,y);ctx.scale(scale,scale);ctx.rotate(big?0:-g.p.yaw);
  ctx.translate(-center.x,-center.z);ctx.lineJoin='round';ctx.lineCap='round';
  const roads=big?g.world.roads:g.world.roads.filter(s=>Math.abs(s.mid.x-center.x)<370&&Math.abs(s.mid.z-center.z)<370);
  const draw=(list,color,width)=>{
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width/scale;
    for(const s of list){
      const pts=s.pts||s.points;ctx.moveTo(pts[0].x,pts[0].z);
      for(const p of pts)ctx.lineTo(p.x,p.z);
    }
    ctx.stroke();
  };
  if(!big){
    ctx.fillStyle='#33434d';
    for(const [,x,,z,a,w,l] of g.world.city.buildings)if(Math.abs(x-center.x)<260&&Math.abs(z-center.z)<260){
      ctx.save();ctx.translate(x,z);ctx.rotate(-a);ctx.fillRect(-w*3.6,-l*3.6,w*7.2,l*7.2);ctx.restore();
    }
  }
  draw(roads,'#111e27',big?4:20);
  draw(roads,'#8a9da8',big?2.25:12);
  draw(roads.filter(s=>s.lanes>=2),'#c6d3d4',big?3.25:15);
  draw(roads.filter(s=>s.highway),'#efbb71',big?4:12);
  for(const l of g.world.lines)draw(l.legs,l.number===1?'#4fb9fb':'#a88afd',big?4:3);
  if(g.job?.seg)draw(g.route.map(e=>e.seg),'#ff6435',big?7:10);
  if(g.mode==='bus')draw(g.busStop.route.map(e=>e.seg),'#4bdfaf',big?7:8);
  if(!big){
    ctx.fillStyle='#ffffffa8';
    for(const c of g.traffic.cars){
      ctx.save();ctx.translate(c.p.x,c.p.z);ctx.rotate(c.p.yaw);ctx.fillRect(-1.65,-3,3.3,6);ctx.restore();
    }
  }
  const orient=big?0:g.p.yaw;
  function icon(p,color,text,r){
    ctx.save();ctx.translate(p.x,p.z);ctx.rotate(orient);ctx.scale(1/scale,1/scale);
    ctx.fillStyle=color;ctx.strokeStyle='white';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`bold ${r*1.21}px Arial`;
    ctx.fillText(text,0,1);ctx.restore();
  }
  for(const st of g.world.stations){
    icon(st.entry,st.services[0].service.number===1?'#1479ce':'#785ad6','M',big?13:17);
    if(big){
      const shift=zoom<1.35&&st.name==='Central'?-22:zoom<1.35&&st.name==='East Market'?26:0;
      ctx.save();ctx.translate(st.entry.x+shift/scale,st.entry.z);ctx.scale(1/scale,1/scale);
      ctx.font='bold 17px Arial';ctx.lineWidth=5;ctx.strokeStyle='#18252d';ctx.fillStyle='white';ctx.textAlign='center';
      ctx.strokeText(st.name,0,-20);ctx.fillText(st.name,0,-20);ctx.restore();
    }
  }
  if(!big||zoom>2)for(const stop of g.world.busStops){
    if(big||dist(stop.p,center)<250)icon(stop.p,'#158265','B',big?9:12);
  }
  if(g.job)icon(g.job.target,'#f66835','◆',16);
  if(g.mode==='walk')icon(g.car,'#395571','P',15);
  ctx.translate(g.p.x,g.p.z);ctx.rotate(g.p.yaw);ctx.scale(1/scale,1/scale);
  ctx.beginPath();ctx.moveTo(0,-21);ctx.lineTo(15,16);ctx.lineTo(0,10);ctx.lineTo(-15,16);ctx.closePath();
  ctx.fillStyle='#ff6435';ctx.fill();ctx.lineWidth=3.5;ctx.strokeStyle='white';ctx.stroke();ctx.restore();
  ctx.save();ctx.translate(W-36,35);ctx.beginPath();ctx.arc(0,0,21,0,Math.PI*2);ctx.fillStyle='#111822e0';ctx.fill();
  ctx.font='bold 20px Arial';ctx.textAlign='center';ctx.fillStyle='white';ctx.fillText('N',0,7);
  ctx.rotate(-orient);ctx.beginPath();ctx.moveTo(0,-27);ctx.lineTo(-6,-17);ctx.lineTo(6,-17);ctx.fillStyle='#ff6739';ctx.fill();ctx.restore();
  return scale;
}
export function mapEvents(canvas,g,travel) {
  const {world}=g,roads=world.roads.filter(s=>!s.highway),list=roads.length?roads:world.roads;
  const first=list[0].mid;
  let center={x:first.x,z:first.z}, zoom=1, scale, drag;
  function fit(){
    const xs=list.map(s=>s.mid.x),zs=list.map(s=>s.mid.z);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
    center={x:(left+right)/2,z:(top+bottom)/2};
    zoom=clamp(Math.min(5150/(right-left),3200/(bottom-top)),.15,5);render();
  }
  function render(){scale=drawMap(canvas,g,true,center,zoom);}
  const rect=canvas.getBoundingClientRect();canvas.width=rect.width*1.5;canvas.height=rect.height*1.5;
  fit();
  canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0018),.15,15);render();};
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,center};};
  canvas.onpointermove=e=>{
    if(!drag)return;
    center={x:drag.center.x-(e.clientX-drag.x)*1.5/scale,z:drag.center.z-(e.clientY-drag.y)*1.5/scale};
    render();
  };
  canvas.onpointerup=e=>{
    if(!drag)return;
    const moved=Math.hypot(e.clientX-drag.x,e.clientY-drag.y);drag=null;
    if(moved>5)return;
    const p={x:center.x+(e.offsetX*1.5-canvas.width*.5)/scale,z:center.z+(e.offsetY*1.5-canvas.height*.5)/scale};
    const st=world.stations.find(st=>dist(st.entry,p)<18/scale);
    if(st)return travel(()=>g.quickStation(st));
    const stop=zoom>2&&world.busStops.find(s=>dist(s.p,p)<13/scale);
    if(stop)return travel(()=>g.quickBus(stop));
    const r=world.nearest(p,Math.min(160,18/scale));
    if(r)travel(()=>g.spawn(r.seg,r.d));
  };
  return fit;
}
