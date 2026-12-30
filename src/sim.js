import {clamp,delta,dist,heading,mix,move,onEdge,path,random,roadName,sample} from './world.js';

export function signal(n,yaw,time) {
  if(!n.signal)return 'green';
  const phase=(time+n.id*2.18+(Math.abs(Math.sin(yaw))>.707?12:0))%24;
  return phase<9?'green':phase<11?'amber':'red';
}
export function following(v,target,gap=Infinity,lead=0,headway=1.5) {
  const a=2.45;
  const safe=2+Math.max(0,v*headway+v*(v-lead)/(2*Math.sqrt(a*3.2)));
  return clamp(a*(1-(v/Math.max(1,target))**4-(safe/Math.max(.1,gap))**2),-8,a);
}
function choose(e,rng) {
  const list=e.to.out.filter(o=>o.seg!==e.seg);
  if(!list.length)return e.to.out[0];
  const straight=list.slice().sort((a,b)=>Math.abs(delta(e.end,a.start))-Math.abs(delta(e.end,b.start)))[0];
  return rng()<(e.seg.highway?.8:.52)?straight:list[Math.floor(rng()*list.length)];
}
function pose(car) {
  const {edge:e,d,lane,next}=car;
  const p=onEdge(e,d,lane);
  if(next&&e.len-d<12){
    const f=1-(e.len-d)/12, to=onEdge(next,0,Math.min(lane,next.seg.lanes-1));
    const end=onEdge(e,e.len,lane);
    p.x+=f*f*(to.x-end.x)*.5;p.z+=f*f*(to.z-end.z)*.5;
    p.yaw+=delta(p.yaw,to.yaw)*f*.5;
  }
  if(car.prev&&d<12){
    const f=1-d/12,from=car.prev,to=onEdge(e,0,lane);
    p.x+=f*f*(from.x-to.x)*.5;p.z+=f*f*(from.z-to.z)*.5;
    p.yaw+=delta(p.yaw,from.yaw)*f*.5;
  }
  return p;
}
export class Traffic {
  constructor(world) {
    this.world=world;this.cars=[];this.rng=random(4567);this.last=-10;this.limit=95;
  }
  populate(p) {
    const rng=this.rng;
    const nearby=this.world.edges.filter(e=>e.len>18&&dist(e.seg.mid,p)<545);
    this.cars=this.cars.filter(c=>dist(c.p,p)<620&&c.vanished!==true).slice(0,this.limit);
    if(!nearby.length)return;
    for(let i=0;i<this.limit*3&&this.cars.length<this.limit;i++){
      const e=nearby[Math.floor(rng()*nearby.length)];
      const lane=Math.floor(rng()*e.seg.lanes),d=e.len*(.12+.76*rng());
      const pos=onEdge(e,d,lane);
      if(dist(pos,p)<(this.last<0?15:100)||this.cars.some(c=>dist(c.p,pos)<13))continue;
      this.cars.push({edge:e,next:choose(e,rng),d,lane,target:lane,v:e.seg.limit*(.09+rng()*.11),
        factor:.8+rng()*.31,headway:1.15+rng()*.85,p:pos,cool:2+rng()*3,color:Math.floor(rng()*10)});
    }
  }
  tick(dt,time,player) {
    if(time-this.last>1.25){this.populate(player);this.last=time;}
    const buckets=new Map();
    for(const c of this.cars) {
      if(!buckets.has(c.edge))buckets.set(c.edge,[]);
      buckets.get(c.edge).push(c);
    }
    for(const c of this.cars){
      const e=c.edge,seg=e.seg,n=e.to,left=e.len-c.d;
      let gap=Infinity,lead=0;
      const obstacle=(g,v)=>{if(g<gap){gap=g;lead=v;}};
      for(const o of buckets.get(e))if(o.d>c.d&&Math.abs(o.lane-c.lane)<.78)obstacle(o.d-c.d-4.65,o.v);
      if(c.next)for(const o of buckets.get(c.next)||[])if(Math.abs(o.lane-Math.min(c.lane,c.next.seg.lanes-1))<.8)obstacle(left+o.d-4.65,o.v);
      if(dist(player,c.p)<70&&Math.abs(player.y-c.p.y)<2.7) {
        const a=delta(c.p.yaw,heading(c.p,player)),r=dist(c.p,player);
        if(Math.cos(a)>0&&Math.abs(Math.sin(a)*r)<1.95)obstacle(r-4.55,Math.max(0,Math.cos(delta(c.p.yaw,player.yaw))*player.v));
      }
      c.cool-=dt;
      if(seg.lanes>1&&c.cool<0&&left>23&&(gap<c.v*2+5||c.lane<seg.lanes-1)){
        for(const lane of [c.target+1,c.target-1]){
          if(lane<0||lane>=seg.lanes||lane<c.target&&gap>c.v*2+5)continue;
          const clear=buckets.get(e).every(o=>o===c||Math.abs(o.target-lane)>.8&&Math.abs(o.lane-lane)>.8||
            (o.d>c.d?o.d-c.d>8+c.v*1.8:c.d-o.d>6+o.v*1.35));
          if(clear){c.target=lane;c.cool=5;break;}
        }
      }
      c.lane+=clamp(c.target-c.lane,-dt*.54,dt*.54);
      const phase=signal(n,e.end,time),stop=left-n.radius-3;
      if(stop>0&&(phase==='red'||phase==='amber'&&stop>c.v*.7))obstacle(stop,0);
      if(n.junction&&left<45&&left>n.radius+1){
        if(n.lock&&n.lock!==c&&n.until>time)obstacle(Math.max(.4,stop),0);
        else if(left<n.radius+8&&phase!=='red'&&gap>6){
          n.lock=c;n.until=time+(seg.highway?.65:1.5);
        }
      }
      let target=seg.limit/3.6*c.factor;
      if(c.next&&left<38){
        const turn=Math.abs(delta(e.end,c.next.start));
        const exit=turn>.58?6.2:c.next.seg.limit/3.6;
        target=Math.min(target,Math.sqrt(exit**2+Math.max(0,left-8)*5));
      }
      c.acc=following(c.v,target,gap,lead,c.headway);
      c.v=Math.max(0,c.v+dt*c.acc);
      c.d+=Math.min(c.v*dt,Math.max(0,gap-.18));
      if(c.d>=e.len){
        if(!c.next){c.vanished=true;continue;}
        c.prev=onEdge(e,e.len,c.lane);
        c.d-=e.len;c.edge=c.next;c.next=choose(c.edge,this.rng);
        c.target=Math.min(c.target,c.edge.seg.lanes-1);c.lane=Math.min(c.lane,c.edge.seg.lanes-1);
      }
      c.p=pose(c);
    }
  }
}
const damp=(a,b,k,dt)=>mix(a,b,1-Math.exp(-dt*k));
export class Game {
  constructor(world){
    this.world=world;
    this.time=0;this.money=0;this.jobs=0;this.view=0;this.assist=true;
    this.note='';this.until=0;this.traffic=new Traffic(world);
    this.spawn(world.starts.Downtown);
  }
  say(text,seconds=3){this.note=text;this.until=this.time+seconds;}
  spawn(seg,at=seg.len*.32,reverse=false){
    const e=seg.edges[reverse?1:0]||seg.edges[0];
    const p=onEdge(e,e.rev?seg.len-at:at,seg.lanes>1?1:0);
    this.car={...p,v:0,steer:0,acc:0,tilt:0};
    this.p=this.car;this.mode='drive';this.look=0;this.pitch=0;
    this.road=this.world.nearest(p,25,seg);this.cameraReset=true;
    this.traffic.cars=[];this.traffic.last=-10;this.traffic.populate(p);this.traffic.last=this.time;
    this.route=[];this.lastRoute=null;
  }
  reset(){
    const near=this.world.nearest(this.p,150)||this.road;
    if(!near)return this.spawn(this.world.starts.Downtown);
    this.spawn(near.seg,clamp(near.d,4,near.seg.len-4),Math.cos(this.p.yaw-near.yaw)<0);
    this.say('Vehicle recovered');
  }
  get nearestStation(){
    let closest,range=Infinity;
    for(const st of this.world.stations){
      const d=dist(st.entry,this.p);
      if(d<range){range=d;closest=st;}
    }
    return {st:closest,range};
  }
  get nearbyBuses(){
    return this.world.busStops.filter(s=>dist(s.p,this.p)<33&&Math.abs(s.p.y-this.p.y)<5)
      .sort((a,b)=>dist(a.p,this.p)-dist(b.p,this.p));
  }
  quickBus(stop){
    const e=stop.e;
    this.spawn(e.seg,e.rev?e.len-stop.d:stop.d,e.rev);
    this.p=move(onEdge(e,stop.d,e.seg.lanes-1),2.75,0,.17);
    this.p.yaw-=Math.PI/2;this.mode='walk';
  }
  board(stop){
    const edge=stop.e;
    const lane=edge.seg.lanes-1;
    const pos=onEdge(edge,stop.d,lane);
    this.car.v=0;this.mode='bus';this.busStop=stop;this.wait=1.5;this.arrived=false;
    this.bus={edge,d:stop.d,next:stop.route[1],lane,index:0,remaining:stop.len,v:0};
    this.p={...pos,v:0};this.look=0;this.pitch=0;this.cameraReset=true;this.busView=0;
    this.traffic.cars=this.traffic.cars.filter(c=>dist(c.p,pos)>10);
  }
  busStep(dt) {
    const c=this.bus,stop=this.busStop,route=stop.route;
    this.wait-=dt;
    if(this.arrived){
      if(this.wait<=0){
        if(stop.next.len)this.board(stop.next);
        else this.interact('KeyB');
      }
      return;
    }
    if(this.wait>0)return;
    const e=c.edge,left=e.len-c.d;
    let gap=c.remaining+2,lead=0;
    const light=signal(e.to,e.end,this.time);
    const line=left-e.to.radius-5.3;
    if(c.next&&light!=='green'&&line>0&&line<gap&&c.v*c.v<line*14)gap=line+1.5;
    for(const car of this.traffic.cars){
      const ahead=car.edge===e?car.d-c.d:car.edge===c.next?left+car.d:Infinity;
      if(ahead>0&&ahead-7.4<gap&&Math.abs(car.lane-Math.min(c.lane,car.edge.seg.lanes-1))<.86){
        gap=ahead-7.4;lead=car.v;
      }
    }
    const turn=c.next&&Math.abs(delta(e.end,c.next.start))>.52;
    const limit=Math.min(18,e.seg.limit/3.6,turn?Math.sqrt(22+4*left):Infinity);
    const accel=following(c.v,limit,gap,lead,1.45);
    c.v=Math.max(0,c.v+clamp(accel,-5,1.95)*dt);
    const step=Math.min(c.remaining,c.v*dt,Math.max(0,gap-.1));
    c.d+=step;c.remaining-=step;
    if(c.d>=e.len&&c.next){
      c.prev=onEdge(e,e.len,c.lane);
      c.d-=e.len;c.edge=route[++c.index];c.next=route[c.index+1];
      c.lane=c.edge.seg.lanes-1;
    }
    if(c.remaining<.65){
      this.arrived=true;this.wait=8;c.v=0;
    }
    this.p={...pose(c),v:c.v};
    this.road=this.world.nearest(this.p,30,c.edge.seg)||this.road;
  }
  quickStation(st){
    if(st.curb)this.spawn(st.curb.seg,st.curb.d);
    this.mode='walk';this.p=move(st.entry,0,7);this.p.yaw+=Math.PI;
    this.p.y=st.entry.y;this.cameraReset=true;
  }
  platform(st,index=0){
    this.station=st;this.mode='platform';this.platformX=0;this.platformZ=0;
    this.which=index;this.service=st.services[index];
    const first=this.service.route.points[0];
    this.p=move(first,4,0,1.05);this.p.yaw=first.yaw-.9;
    this.wait=0;this.look=0;this.pitch=0;this.cameraReset=true;
  }
  interact(code){
    const {st,range}=this.nearestStation;
    if(code==='KeyB'&&this.mode==='bus'&&this.arrived){
      const s=this.busStop.next;
      this.p=move(onEdge(s.e,s.d,s.e.seg.lanes-1),2.8,0,.16);
      this.p.yaw-=Math.PI/2;this.mode='walk';this.cameraReset=true;this.look=0;
      this.road=this.world.nearest(this.car,25);
      return;
    }
    if(code==='KeyF'){
      if(this.mode==='drive'){
        if(Math.abs(this.car.v)>2)return this.say('Stop before leaving the car');
        this.car.v=0;this.car.acc=0;this.p=move(this.car,1.65);this.mode='walk';this.look=0;
      }else if(this.mode==='walk'){
        if(dist(this.car,this.p)>6)return this.say('Move closer to your car · R to recover');
        this.p=this.car;this.mode='drive';this.cameraReset=true;
      }else if(this.mode==='platform'){
        this.p=move(this.station.entry,0,6);this.mode='walk';this.pitch=0;this.cameraReset=true;
      }
      return;
    }
    if(code==='KeyQ'&&this.mode==='platform'){
      const options=this.world.stations.filter(s=>dist(s.entry,this.station.entry)<15).flatMap(s=>s.services.map((v,i)=>({s,i,v})));
      const next=options[(options.findIndex(o=>o.v===this.service)+1)%options.length];
      this.platform(next.s,next.i);
    }
    if(code!=='KeyE')return;
    if(this.mode==='drive'||this.mode==='walk'){
      if(range>39)return this.say('Use the map to find a metro entrance');
      if(Math.abs(this.car.v)>2)return this.say('Stop to enter the station');
      this.car.v=0;this.car.acc=0;this.platform(st);
    }else if(this.mode==='platform'){
      this.mode='ride';this.travel=0;this.trainSpeed=0;this.wait=1.25;this.look=0;this.pitch=0;
      this.cameraReset=true;this.arrived=false;
    }else if(this.mode==='ride'&&this.arrived){
      const {service,index,next}=this.service;
      this.platform(next,next.services.findIndex(s=>s.service===service&&s.index===(index+1)%service.stops.length));
    }
  }
  ride(dt,fast) {
    const {route,service,index,next}=this.service;
    if(this.arrived){
      this.wait-=dt;
      if(this.wait<=0){this.service=next.services.find(o=>o.service===service&&o.index===(index+1)%service.stops.length);
        this.travel=0;this.arrived=false;this.wait=.6;this.cameraReset=true;}
      return;
    }
    dt*=fast?6:1;
    this.wait-=dt;
    if(this.wait<0){
      this.trainSpeed=Math.min(26,this.trainSpeed+dt*2.2,Math.sqrt(Math.max(0,4.6*(route.len-this.travel))));
      this.travel+=dt*this.trainSpeed;
      if(this.travel>=route.len-.1){
        this.travel=route.len;this.arrived=true;this.wait=9;this.trainSpeed=0;
        if(this.job?.kind==='metro'&&this.job.station===next)this.complete();
      }
    }
    this.p=sample(route.points,this.travel);
  }
  jobStart(kind){
    if(kind==='metro'){
      const {st}=this.nearestStation;
      if(!st)return;
      const station=st.services[0].next;
      this.job={kind,station,from:st,pay:65,title:`Metro · ${station.name}`,target:st.entry};
      return;
    }
    const start=this.road.seg,from=start.edges.find(e=>Math.cos(this.car.yaw-e.start)>0)||start.edges[0];
    const destinations=this.world.roads.filter(s=>s!==start&&!s.highway&&!s.tunnel&&s.len>30&&dist(s.mid,this.p)>150);
    const range=kind==='taxi'?950:380;
    destinations.sort((x,y)=>Math.abs(dist(x.mid,this.p)-range)-Math.abs(dist(y.mid,this.p)-range));
    for(const s of destinations.slice(this.jobs%8,this.jobs%8+80)){
      const list=path(from.to,s.edges[0].from);
      if(!list)continue;
      const len=list.reduce((n,e)=>n+e.len,0)+s.len/2;
      this.job={kind,seg:s,target:s.mid,title:kind==='taxi'?'Taxi drop-off':'Parcel delivery',pay:Math.round(24+len*.095)};
      this.lastRoute=null;this.navigate();return;
    }
    this.say('No route from here · try another road');
  }
  complete(){
    this.money+=this.job.pay;this.jobs++;this.say(`Job complete   +$${this.job.pay}`,5);
    this.job=null;this.route=[];
  }
  navigate(){
    const job=this.job;
    if(!job?.seg||!this.road)return;
    const seg=this.road.seg;
    const e=seg.edges.find(e=>Math.cos(this.car.yaw-(this.road.yaw+(e.rev?Math.PI:0)))>0)||seg.edges[0];
    if(e===this.lastRoute)return;
    this.lastRoute=e;
    const opts=job.seg.edges.map(end=>{
      const via=path(e.to,end.from);
      return via?[e,...via,end]:null;
    }).filter(Boolean);
    const cost=a=>a.reduce((n,v)=>n+v.len,0);
    this.route=seg===job.seg?[e]:opts.sort((a,b)=>cost(a)-cost(b))[0]||[];
  }
  drive(dt,input){
    const p=this.car,prev=this.road;
    const {throttle,turn,brake}=input;
    const speed=Math.abs(p.v),s=prev?.seg;
    const accel=brake?-Math.sign(p.v)*12:throttle*p.v<0?throttle*9:
      throttle>0?5.7/(1+speed*.026):throttle<0?-3.2:0;
    p.acc=damp(p.acc,accel,brake?18:9,dt);
    p.v=clamp(p.v+p.acc*dt,-10,52);
    const drag=(.23+.0021*speed*speed+(!throttle?.38:0))*dt;
    p.v=Math.sign(p.v)*Math.max(0,Math.abs(p.v)-drag);
    if((brake&&speed<.45)||(!throttle&&Math.abs(p.v)<.09)){p.v=0;p.acc=0;}
    p.steer=damp(p.steer,turn,turn?7:10,dt);
    const steering=.57/(1+speed*.035+speed*speed*.012);
    let yawRate=p.v*Math.tan(steering*p.steer)/2.68;
    if(this.assist&&prev&&!turn&&p.v>2&&prev.gap<s.width+1){
      const dir=Math.cos(prev.yaw-p.yaw)<0?-1:1;
      const look=sample(s.pts,prev.d+dir*(3+speed*.45));
      const error=delta(p.yaw,look.yaw+(dir<0?Math.PI:0));
      if(Math.abs(error)<.38)yawRate+=clamp(error*2.9,-.6,.6);
    }
    p.yaw+=yawRate*dt;
    const next=move(p,0,p.v*dt);
    const r=this.world.nearest(next,30,s);
    if(r&&r.dy<4){
      const edge=r.seg.width-.82,atNode=r.d<r.seg.a.radius||r.d>r.seg.len-r.seg.b.radius;
      if(r.gap>edge&&!atNode){
        if(r.seg.highway||r.seg.elevated||r.seg.tunnel||r.seg.slope){
          const wall=move(r,Math.sign(r.side)*edge);
          next.x=wall.x;next.z=wall.z;
          const h=r.yaw+(Math.cos(p.yaw-r.yaw)<0?Math.PI:0);
          p.yaw+=delta(p.yaw,h)*.24;p.v*=Math.exp(-dt*3);
        } else if(r.gap>edge+1.3){
          p.v*=Math.exp(-dt*2.6);
          if(r.gap>edge+4.2&&r.gap>(prev?.gap||0)){p.v=0;return;}
        }
      }
      next.y=r.y;
      this.road=r;
    } else {p.v=0;return;}
    for(const o of this.traffic.cars){
      if(Math.abs(o.p.y-p.y)>2.3||dist(o.p,next)>4.7)continue;
      const angle=heading(next,o.p)-p.yaw, gap=dist(next,o.p);
      if(Math.abs(Math.sin(angle)*gap)<1.88&&Math.abs(Math.cos(angle)*gap)<4.38&&gap<dist(p,o.p)){
        p.v*=.3;p.acc=0;return;
      }
    }
    p.tilt=damp(p.tilt,Math.atan2((next.y-p.y)*Math.sign(p.v),Math.max(.01,dist(next,p))),9,dt);
    Object.assign(p,next);
    this.navigate();
    if(this.job?.seg&&dist(p,this.job.target)<14&&Math.abs(p.y-this.job.target.y)<3&&Math.abs(p.v)<1.6)this.complete();
  }
  step(dt,input){
    this.time+=dt;
    if(this.mode==='ride'){this.ride(dt,input.fast);return;}
    if(this.mode==='bus'){
      const n=input.fast&&!this.arrived?5:1;
      this.time+=dt*(n-1);
      for(let i=0;i<n&&this.mode==='bus';i++){
        this.busStep(dt);
        this.traffic.tick(dt,this.time,this.p);
        if(this.arrived)break;
      }
      return;
    }
    if(this.mode==='drive')this.drive(dt,input);
    else {
      const p=this.p;
      p.yaw+=input.turn*dt*2;
      const q=move(p,input.side*dt*4,input.throttle*dt*(input.fast?8:4));
      if(this.mode==='walk'){
        const r=this.world.nearest(q,22);
        q.y=r&&r.gap<r.seg.width+2&&r.dy<3?r.y+.15:this.world.ground(q)+.2;
        if(Math.abs(q.y-p.y)<3&&!this.world.blocked(q))Object.assign(p,q);
      }else{
        const a=this.service.route.points[0],d=dist(a,q),angle=heading(a,q)-a.yaw;
        Object.assign(p,move(a,clamp(Math.sin(angle)*d,2.6,6.3),clamp(Math.cos(angle)*d,-36,36),1.05),{yaw:p.yaw});
      }
    }
    this.traffic.tick(dt,this.time,this.car);
  }
}
