import {CITY_FORMAT} from './crp.js';

export const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
export const mix=(a,b,t)=>a+(b-a)*t;
export const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const heading=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
export function random(seed) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
export function move(p,side=0,forward=0,up=0) {
  const s=Math.sin(p.yaw), c=Math.cos(p.yaw);
  return {x:p.x+side*c+forward*s,z:p.z+side*s-forward*c,y:p.y+up,yaw:p.yaw};
}
// The renderer and tire contact queries share the same corners and diagonal.
export function stripCorners(a,b,left,right,low=0,high=low){
  return [move(a,left,0,low),move(a,right,0,high),move(b,right,0,high),move(b,left,0,low)];
}
function triangleHeight(p,a,b,c){
  const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z;
  const det=bx*cz-bz*cx;
  if(Math.abs(det)<1e-9)return;
  const x=p.x-a.x,z=p.z-a.z;
  const u=(x*cz-z*cx)/det,v=(bx*z-bz*x)/det;
  if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)return a.y+u*(b.y-a.y)+v*(c.y-a.y);
}
export function stripHeight(p,[a,b,c,d]){
  return triangleHeight(p,a,b,c)??triangleHeight(p,a,c,d);
}
export const vergeWidth=r=>r.highway?.58:r.lanes>=2?5.5:2.9;
const connected=(a,b)=>a===b||a.a===b.a||a.b===b.a||a.a===b.b||a.b===b.b;
export class Grid {
  constructor(size) {this.size=size;this.cells=new Map();}
  add(p,item=p) {
    const k=Math.floor(p.x/this.size)*65536+Math.floor(p.z/this.size);
    if(!this.cells.has(k))this.cells.set(k,[]);
    this.cells.get(k).push(item);
  }
  near(p,r) {
    const out=[],s=this.size;
    for(let x=Math.floor((p.x-r)/s);x<=Math.floor((p.x+r)/s);x++)
      for(let z=Math.floor((p.z-r)/s);z<=Math.floor((p.z+r)/s);z++){
        const cell=this.cells.get(x*65536+z);
        if(cell)out.push(...cell);
      }
    return out;
  }
}
const streetNames='Alder Westland Birch Hawthorn Carlton King Union Pacific Cedar Crown Sunset Orchard River Pine Queens Madison Grant Bell Wellington Hudson Franklin Park Oak Broad Market Garden Canal Ash York Brighton Stone Mill Beacon Kent Fulton Lake Silver Cherry Washington Summer Linden'.split(' ');
export function roadName(seg) {
  if(seg.highway)return seg.ramp?'Expressway ramp':`M${seg.seed%9+1} Expressway`;
  return streetNames[seg.seed%streetNames.length]+(seg.lanes>=2?' Avenue':seg.one?' Lane':' Street');
}
function curve(a,b,dx,dz,ex,ez) {
  const len=dist(a,b), tangent=len*.36, count=clamp(Math.ceil(len/4),3,110);
  const pts=[];
  for(let i=0;i<=count;i++){
    const t=i/count, u=1-t, f=t*t*(3-2*t);
    const p={
      x:mix(a.x,b.x,f)+3*t*u*tangent*(u*dx+t*ex),
      z:mix(a.z,b.z,f)+3*t*u*tangent*(u*dz+t*ez),
      y:mix(a.y,b.y,t), d:0
    };
    if(i) p.d=pts[i-1].d+dist(p,pts[i-1]);
    pts.push(p);
  }
  for(let i=0;i<=count;i++)pts[i].yaw=heading(pts[Math.max(0,i-1)],pts[Math.min(count,i+1)]);
  return pts;
}
export function sample(pts,d) {
  let lo=0,hi=pts.length-1;
  while(hi-lo>1) {const k=(lo+hi)>>1; if(pts[k].d<=d)lo=k;else hi=k;}
  const a=pts[lo],b=pts[hi],t=clamp((d-a.d)/(b.d-a.d||1),0,1);
  return {x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),y:mix(a.y,b.y,t),yaw:a.yaw+delta(a.yaw,b.yaw)*t};
}
export function onEdge(e,d,lane=0) {
  const p=sample(e.seg.pts,e.rev?e.len-d:d);
  if(e.rev)p.yaw+=Math.PI;
  return move(p,(lane-(e.seg.one?(e.seg.lanes-1)*.5:-.5))*3.55);
}
function edge(seg,rev,graph) {
  const from=rev?seg.b:seg.a, to=rev?seg.a:seg.b;
  const e={from,to,len:seg.len,seg,rev};
  e.start=onEdge(e,0).yaw; e.end=onEdge(e,e.len).yaw;
  from[graph].push(e);
  return e;
}
export function path(start,goal,graph='out') {
  const cost=new Map([[start,0]]),via=new Map(),open=new Set([start]);
  while(open.size){
    let p, best=Infinity;
    for(const n of open){const score=cost.get(n)+dist(n,goal);if(score<best){best=score;p=n;}}
    if(p===goal){
      const list=[];
      while(p!==start){const e=via.get(p);list.push(e);p=e.from;}
      return list.reverse();
    }
    open.delete(p);
    for(const e of p[graph]){
      const c=cost.get(p)+e.len;
      if(c<(cost.get(e.to)??Infinity)){cost.set(e.to,c);via.set(e.to,e);open.add(e.to);}
    }
  }
  return null;
}
const names={35500:'West End',16856:'Lakeview',27282:'Central',21220:'East Market',12311:'Union',25416:'Union',17696:'Pine Grove',26770:'Old Town',25610:'Harbor',28037:'Kings Park',36236:'Riverside',24403:'Mill Hill',12096:'East Point'};
function metro(world) {
  const {city,nodes,tracks}=world, lines=[], stations=[];
  const platforms=tracks.filter(s=>/Metro Station/i.test(s.type));
  const links=new Map(city.segments.filter(s=>s[10]==='Metro Line').map(s=>[s[1],s[2]]));
  const entrances=city.buildings.filter(b=>/Metro/i.test(b[8])&&!/Pillar|Sub Building/i.test(b[8])).map(([id,x,y,z])=>({x,y,z,id}));
  for(const line of city.transit.filter(t=>t.type==='Metro')){
    const seen=new Set(),stops=[];
    for(let id=line.first;nodes.has(id)&&!seen.has(id);id=links.get(id)) {
      seen.add(id);
      const stop=nodes.get(id);
      const score=t=>dist(t.mid,stop)+Math.abs(t.mid.y-stop.y)*4;
      const track=platforms.slice().sort((a,b)=>score(a)-score(b))[0];
      if(!track||score(track)>125)continue;
      let station=stations.find(st=>st.track===track);
      if(!station) {
        const p=track.mid;
        const entry=entrances.slice().sort((a,b)=>dist(a,p)-dist(b,p))[0];
        const entryPos=entry&&dist(entry,p)<120?entry:{x:p.x,y:world.ground(p),z:p.z};
        const curb=world.nearest(entryPos,110);
        station={track,p,entry:{...entryPos,yaw:curb?heading(entryPos,curb):p.yaw},
          name:(city.source==='BigDog'&&names[track.id])||`Station ${stations.length+1}`,curb,services:[]};
        stations.push(station);
      }
      stops.push(station);
    }
    if(stops.length<2)continue;
    const service={number:line.number,stops,legs:[]};
    for(let i=0;i<stops.length;i++){
      const a=stops[i],b=stops[(i+1)%stops.length];
      const route=stationRoute(a,b);
      service.legs.push(route);
      a.services.push({service,index:i,route,next:b});
    }
    lines.push(service);
  }
  world.stations=stations;world.lines=lines;
}
function stationRoute(a,b){
  let best=Infinity, points=null;
  for(const x of [a.track.a,a.track.b]) for(const y of [b.track.a,b.track.b]){
    const edges=path(x,y,'rail');
    if(!edges)continue;
    const len=edges.reduce((n,e)=>n+e.len,0);
    if(len>=best)continue;
    best=len;
    function half(st,node){
      const pts=st.track.pts;
      return [st.p,...(node===st.track.a?pts.filter(p=>p.d<st.track.len/2).reverse():pts.filter(p=>p.d>st.track.len/2))];
    }
    points=half(a,x);
    for(const e of edges)points.push(...(e.rev?e.seg.pts.slice().reverse():e.seg.pts).slice(1));
    points.push(...half(b,y).reverse().slice(1));
  }
  const inferred=!points;
  points=(points||[a.p,b.p]).filter((p,i,all)=>!i||dist(all[i-1],p)>.01).map(p=>({...p}));
  for(let i=0;i<points.length;i++){
    const p=points[i],prev=points[i-1];
    p.d=prev?prev.d+dist(prev,p):0;
    p.yaw=heading(prev||p,points[i+1]||p);
  }
  return {points,len:points.at(-1).d,inferred};
}
// The simulation stores stop links separately from the road graph. Project each
// stop to its curb and follow directed streets between successive stop pairs.
function buses(world){
  const links=new Map(world.city.segments.filter(s=>s[10]==='Bus Line').map(s=>[s[1],s[2]]));
  world.busStops=[];world.busLines=[];
  for(const line of world.city.transit.filter(t=>t.type==='Bus')){
    const seen=new Set(),stops=[];
    for(let id=line.first;world.nodes.has(id)&&!seen.has(id);id=links.get(id)){
      seen.add(id);
      const p=world.nodes.get(id),r=world.nearest(p,36);
      if(!r)continue;
      const e=r.seg.edges[r.side<0?1:0]||r.seg.edges[0];
      const d=e.rev?e.len-r.d:r.d;
      stops.push({id,p,e,d,number:line.number,name:roadName(e.seg),index:stops.length});
    }
    if(stops.length<2)continue;
    for(let i=0;i<stops.length;i++){
      const a=stops[i],b=stops[(i+1)%stops.length];
      a.next=b;
      const direct=a.e===b.e&&b.d>a.d;
      const between=direct?[]:path(a.e.to,b.e.from);
      if(!between)continue;
      a.route=direct?[a.e]:[a.e,...between,b.e];
      a.len=direct?b.d-a.d:a.e.len-a.d+b.d+between.reduce((n,e)=>n+e.len,0);
      if(a.len>2)world.busStops.push(a);
    }
    world.busLines.push(stops);
  }
}
function cellAt(grid,{x,z}) {
  if(!grid)return -1;
  const {size,cellSize}=grid;
  const col=Math.floor(x/cellSize+size/2),row=Math.floor(-z/cellSize+size/2);
  return col>=0 && row>=0 && col<size && row<size ? row*size+col : -1;
}

export class World {
  constructor(city){
    if(city.format!==undefined && city.format!==1 && city.format!==CITY_FORMAT)
      throw new Error(`Unsupported city format ${city.format}`);
    this.city=city;
    this.nodes=new Map(city.nodes.map(([id,x,y,z,flags,buildingId,type,links])=>
      [id,{id,x,y,z,flags,buildingId,type,links,out:[],roads:[],rail:[]}]));
    this.segmentsById=new Map(city.segments.map(s=>[s[0],s]));
    this.lanesById=new Map((city.lanes??[]).map(l=>[l.id,l]));
    this.buildingsById=new Map(city.buildings.map(b=>[b[0],b]));
    this.roads=[];this.tracks=[];this.edges=[];this.grid=new Grid(40);this.blocks=new Grid(65);
    for(const rec of city.buildings){
      const box=footprint(rec);
      if(box)this.blocks.add(box);
    }
    for(const [id,na,nb,flags,dx,dz,ex,ez,density,seed,type,links] of city.segments){
      const road=/road|highway|expressway/i.test(type),rail=/metro.*track|train.*track/i.test(type);
      if(!road&&!rail)continue;
      const a=this.nodes.get(na),b=this.nodes.get(nb);
      if(!a||!b||dist(a,b)<.5)continue;
      const pts=curve(a,b,dx,dz,ex,ez),len=pts.at(-1).d,mid=sample(pts,len/2);
      const highway=/highway|expressway/i.test(type),ramp=/ramp/i.test(type);
      const one=/oneway|1 way/i.test(type)||(highway&&!/twoway/i.test(type));
      const lanes=ramp?1:/4 lane/i.test(type)&&one?4:/large|3 lane/i.test(type)||highway&&one?3:/medium|4 lane/i.test(type)||one?2:1;
      const tunnel=/tunnel/i.test(type)||/^(Metro Track|Metro Station Track)$/i.test(type);
      const elevated=/bridge|elevated/i.test(type),slope=/slope/i.test(type);
      const width=road?(lanes*3.55*(one?.5:1)+(highway?1.36:.85)):4.2;
      const limit=highway?(ramp?60:110):lanes>=2?60:/gravel/i.test(type)?30:40;
      const seg={id,a,b,pts,len,mid,flags,density,seed,type,highway,ramp,one,lanes,tunnel,elevated,slope,width,limit,links};
      if(rail){
        this.tracks.push(seg);
        if(type.includes('Metro')) {edge(seg,false,'rail');edge(seg,true,'rail');}
        continue;
      }
      a.roads.push(seg); b.roads.push(seg);this.roads.push(seg);
      seg.edges=[edge(seg,!!(flags&16)&&one,'out')];
      if(!one)seg.edges.push(edge(seg,true,'out'));
      this.edges.push(...seg.edges);
      for(let i=1;i<pts.length;i++)this.grid.add(pts[i],{a:pts[i-1],b:pts[i],seg});
    }
    if(!this.roads.length)throw new Error('No recognizable roads in this city.');
    for(const n of this.nodes.values()){
      n.junction=n.roads.length>=3;
      n.signal=n.junction&&!!(n.flags&0x800000)&&!n.roads.some(s=>s.highway);
      n.radius=n.junction?Math.max(...n.roads.map(s=>s.width))+1.8:0;
    }
    metro(this);
    buses(this);
    const street=this.roads.find(r=>r.id===33549&&city.source==='BigDog')||this.roads.find(r=>r.type.includes('Medium Road')&&!r.tunnel)||this.roads[0];
    const pick=(id,fn)=>this.roads.find(r=>r.id===id&&city.source==='BigDog')||this.roads.find(fn);
    this.starts={Downtown:street,Expressway:pick(25,r=>r.highway&&!r.ramp&&!r.tunnel),Tunnel:pick(6848,r=>r.tunnel&&r.highway)||this.roads.find(r=>r.tunnel)};
  }
  // Includes pedestrian and other non-driving lanes, in the original linked order.
  segmentLanes(segmentId) {
    const result=[],seen=new Set();
    let id=this.segmentsById.get(segmentId)?.[11]?.firstLane;
    while(id){
      const lane=this.lanesById.get(id);
      if(seen.has(id) || lane?.segmentId!==segmentId)throw new Error(`Invalid lane chain for segment ${segmentId}`);
      seen.add(id);
      result.push(lane);
      id=lane.nextLane;
    }
    return result;
  }
  // A node can host its own support building while belonging to a station's
  // network. Follow the owner's chain independently of node.buildingId.
  buildingNodes(buildingId) {
    const result=[],seen=new Set();
    let id=this.buildingsById.get(buildingId)?.[9]?.netNode;
    while(id){
      const node=this.nodes.get(id);
      if(!node || seen.has(id))throw new Error(`Invalid node chain for building ${buildingId}`);
      seen.add(id);
      result.push(node);
      id=node.links.nextBuildingNode;
    }
    return result;
  }
  treeType(index) {
    return this.city.treePrefabs?.[this.city.treeTypes?.[index]]??null;
  }
  resourceAt(p,layer) {
    const grid=this.city.resources;
    return grid?.layers[layer]?.[cellAt(grid,p)]??null;
  }
  districtAt(p,park=false) {
    const grid=this.city.districts;
    return grid?.[park?'parks':'districts'].primary[cellAt(grid,p)]??null;
  }
  areaAt(p) {
    const grid=this.city.areas,id=cellAt(grid,p);
    return id<0?null:{id,order:grid.grid[id]};
  }
  height(p,data=this.city.terrain){
    const x=clamp(p.x/16+540,0,1079.999),z=clamp(540-p.z/16,0,1079.999);
    const i=Math.floor(z)*1081+Math.floor(x),u=x%1,v=z%1;
    return mix(mix(data[i],data[i+1],u),mix(data[i+1081],data[i+1082],u),v)/64||0;
  }
  ground(p){return this.height(p);}
  blocked(p){
    for(const b of this.blocks.near(p,47)){
      if(Math.abs(b.y-p.y)>5)continue;
      const x=p.x-b.x,z=p.z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      if(Math.abs(x*c+z*s)<b.W/2+.3&&Math.abs(z*c-x*s)<b.D/2+.3)return true;
    }
    return false;
  }
  wheelContacts(points,road){
    const main=road.seg;
    // Only test this deck and its adjoining strips. A bridge, parallel ramp
    // or tunnel can occupy exactly the same horizontal position.
    const sections=this.grid.near(road,26).filter(q=>connected(q.seg,main));
    for(const pt of points){
      let closest=Infinity,base,adjoining,adjoiningId,junction=false;
      for(const section of sections){
        const {a,b,seg}=section,w=seg.width;
        if(Math.abs(a.x-pt.x)>w+8||Math.abs(a.z-pt.z)>w+8)continue;
        const deck=section.deck??=stripCorners(a,b,-w,w);
        const y=stripHeight(pt,deck);
        if(y!==undefined){
          if(seg===main)base=y;
          else if(Math.abs(y-road.y)<1.4&&(adjoining===undefined||y>adjoining)){
            adjoining=y;adjoiningId=seg.id;
            const node=main.a===seg.a||main.a===seg.b?main.a:main.b;
            junction=node.junction&&dist(pt,node)<node.radius*1.5;
          }
          continue;
        }
        if(seg!==main||base!==undefined)continue;
        const dx=b.x-a.x,dz=b.z-a.z;
        const t=clamp(((pt.x-a.x)*dx+(pt.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
        const gap=(pt.x-a.x-t*dx)**2+(pt.z-a.z-t*dz)**2;
        if(gap>=closest)continue;
        closest=gap;
        // Extend the nearest edge over small holes in the existing road joins.
        pt.y=mix(a.y,b.y,t);pt.surface='edge';pt.roadId=main.id;
        const d=mix(a.d,b.d,.5);
        if(gap>=w*w*.9&&!seg.highway&&!seg.tunnel&&!seg.slope&&d>=seg.a.radius&&d<=seg.len-seg.b.radius){
          const side=Math.sign((pt.x-a.x)*Math.cos(a.yaw)+(pt.z-a.z)*Math.sin(a.yaw));
          const curb=stripHeight(pt,stripCorners(a,b,side*w,side*(w+.22),.165))??
            stripHeight(pt,stripCorners(a,b,side*w,side*(w+vergeWidth(seg)),.15));
          if(curb!==undefined){pt.y=curb;pt.surface='curb';}
        }
      }
      // At a same-level intersection the visible asphalt is the upper face,
      // even while the closest centreline switches to a crossing street.
      if(adjoining!==undefined&&(base===undefined||junction&&adjoining>base&&adjoining-base<.65)){
        pt.y=adjoining;pt.roadId=adjoiningId;pt.surface='road';
      }else if(base!==undefined){
        pt.y=base;pt.roadId=main.id;pt.surface='road';
      }else if(pt.surface===undefined){pt.y=road.y;pt.surface='edge';pt.roadId=main.id;}
    }
    return points;
  }
  nearest(p,r=24,old=null,stayConnected=false) {
    let best,score=Infinity;
    for(const {a,b,seg} of this.grid.near(p,r+6)){
      const linked=!old||connected(old,seg);
      if(stayConnected&&!linked)continue;
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
      const x=a.x+t*dx,z=a.z+t*dz,y=mix(a.y,b.y,t);
      const gap=Math.hypot(p.x-x,p.z-z),dy=p.y===undefined?0:Math.abs(p.y-y);
      const yaw=heading(a,b);
      // Only bias heading at actual intersections. A two-road bend must
      // switch to its successor as soon as the vehicle reaches the join.
      const crossing=stayConnected&&p.yaw!==undefined&&
        ((seg.a.junction&&a.d<seg.a.radius)||(seg.b.junction&&b.d>seg.len-seg.b.radius));
      const alignment=crossing?Math.abs(Math.sin(yaw-p.yaw))**2*Math.min(seg.width,6):0;
      const penalty=gap+dy*2+alignment-(old===seg?.65:0)+(linked?0:3);
      if(gap>r||penalty>=score)continue;
      score=penalty;
      best={seg,x,y,z,d:mix(a.d,b.d,t),yaw,gap,dy,side:(p.x-x)*Math.cos(yaw)+(p.z-z)*Math.sin(yaw)};
    }
    return best;
  }
}
export function footprint([id,x,y,z,angle,w,l,level,type]){
  if(!type||/Pole|Junction|Pillar|Boulder|Rock|Connection|Spawn|Metro|Wind Turbine|forest|Extractor|sub building|drain pipe/i.test(type))return;
  const house=/^L\d|villa|detached/i.test(type);
  return {x,y,z,yaw:-angle,house,W:clamp(w*8*(house?.63:.86),5,64),D:clamp(l*8*(house?.56:.8),5,64)};
}
