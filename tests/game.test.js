import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {unpack,convert} from '../src/crp.js';
import {World,dist,delta,onEdge} from '../src/world.js';
import {Game,following,signal} from '../src/sim.js';

const bytes=fs.readFileSync('BigDog.crp');
const pkg=unpack(bytes),city=convert(pkg),world=new World(city);
const dt=1/60, idle={turn:0,throttle:0};
test('four lossless CRP entries, previews, and metadata',()=>{
  assert.equal(pkg.version,12);
  assert.deepEqual(pkg.entries.map(e=>e.type),[52,3,3,101]);
  for(const e of pkg.entries){
    assert.equal(e.checksum,createHash('md5').update(e.raw).digest('hex'));
    assert.deepEqual(e.raw,fs.readFileSync(`extracted/BigDog/${String(pkg.entries.indexOf(e)).padStart(3,'0')}-${e.name}.bin`));
  }
  for(const i of [1,2])assert.deepEqual([...pkg.entries[i].png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  assert.equal(pkg.entries.at(-1).className,'SaveGameMetaData');
});
test('rejects short streams, bad sizes, missing simulation and invalid manager markers',()=>{
  assert.throws(()=>unpack(bytes.subarray(0,10)),/Truncated/);
  assert.throws(()=>unpack(bytes.subarray(0,512)),/extends beyond/);
  assert.throws(()=>unpack(Buffer.alloc(10)),/signature/);
  assert.throws(()=>convert({entries:pkg.entries.slice(1)}),/no CS1/);
  const entry=pkg.entries[0];
  assert.throws(()=>convert({entries:[{...entry,raw:entry.raw.subarray(0,256)},pkg.entries[3]]}),/NetManager/);
});
test('Lakedale record counts and coordinate sanity',()=>{
  assert.deepEqual(city.warnings,[]);assert.equal(city.name,'Lakedale');assert.equal(city.version,121034);
  assert.deepEqual([city.nodes.length,city.segments.length,city.laneCount,city.buildings.length,city.trees.length/2],
    [6176,6310,19152,5485,229382]);
  assert.equal(city.terrain.length,1081**2);assert.equal(city.water.length,1081**2);
  assert.ok(city.buildings.every(b=>b[8]&&b.slice(1,5).every(Number.isFinite)));
  for(const s of city.segments)assert.ok(world.nodes.has(s[1])&&world.nodes.has(s[2])&&s[10]);
  assert.ok(Math.abs(world.ground(world.starts.Downtown.mid)-world.starts.Downtown.mid.y)<3);
});
test('directed roads connect; all highway dead ends are outside connections',()=>{
  assert.equal(world.roads.length,2688);
  assert.equal(world.roads.filter(s=>s.ramp).length,264);
  assert.equal(world.roads.filter(s=>s.tunnel).length,117);
  for(const r of world.roads) {
    assert.equal(r.edges.length,r.one?1:2);
    assert.ok(dist(r.pts[0],r.a)<.001&&dist(r.pts.at(-1),r.b)<.001);
    for(const e of r.edges){
      assert.ok(e.from.out.includes(e));
      if(r.highway&&!e.to.out.length)assert.ok(Math.max(Math.abs(e.to.x),Math.abs(e.to.z))>8600);
      if(r.one)assert.equal(e.rev,!!(r.flags&16));
      const p=onEdge(e,e.len/2);
      assert.ok(Number.isFinite(p.yaw));
    }
  }
});
test('free driving transitions across highway and tunnel segments; brakes to rest',()=>{
  for(const r of Object.values(world.starts)){
    const g=new Game(world);g.traffic.limit=0;g.spawn(r);
    for(let i=0;i<600;i++)g.step(dt,{...idle,throttle:1});
    assert.ok(g.car.v*3.6>90);assert.notEqual(g.road.seg.id,r.id);
    for(let i=0;i<240;i++)g.step(dt,{...idle,brake:true});
    assert.equal(g.car.v,0);
    g.step(dt,{throttle:-1,turn:1});
    assert.ok(g.car.v<0);
  }
});
test('traffic responds to closing gaps, limits, and alternating signals',()=>{
  assert.ok(following(13,19,8,4)<0);
  assert.ok(following(13,19,110,13)>0);
  assert.ok(following(22,19)<0);
  const n={id:0,signal:true};
  assert.equal(signal(n,0,2),'green');assert.equal(signal(n,Math.PI/2,2),'red');
  assert.equal(signal(n,0,10),'amber');assert.equal(signal(n,0,14),'red');
  const g=new Game(world),c=g.traffic.cars[0],start={...c.p};
  for(let i=0;i<180;i++)g.step(dt,idle);
  assert.ok(dist(start,c.p)>1);
  assert.ok(g.traffic.cars.every(o=>o.v>=0&&Number.isFinite(o.p.x)));
});
test('both driving jobs use connected links and pay exactly once',()=>{
  for(const kind of ['parcel','taxi']){
    const g=new Game(world);g.jobStart(kind);
    assert.ok(g.route.length>1);
    for(let i=1;i<g.route.length;i++)assert.equal(g.route[i-1].to,g.route[i].from);
    const {pay,seg}=g.job;g.spawn(seg,seg.len/2);
    g.step(dt,idle);g.step(dt,idle);
    assert.equal(g.money,pay);assert.equal(g.jobs,1);assert.equal(g.job,null);
  }
});
test('metro: all 22 legs trace physical tracks, reach the next platform and allow exit',()=>{
  assert.equal(world.lines.length,2);assert.equal(world.stations.length,13);
  const services=world.stations.flatMap(st=>st.services.map((v,i)=>({st,v,i})));
  assert.equal(services.length,22);
  for(const {st,v,i} of services){
    assert.equal(v.route.inferred,false);
    const {points}=v.route;
    for(let j=1;j<points.length;j++){
      assert.ok(points[j].d>points[j-1].d&&points[j].d-points[j-1].d<6);
      assert.ok(Math.abs(delta(points[j].yaw,points[j-1].yaw))<.6);
    }
    const g=new Game(world);g.platform(st,i);g.interact('KeyE');
    for(let j=0;j<2000&&!g.arrived;j++)g.step(dt,{...idle,fast:true});
    assert.ok(g.arrived&&dist(g.p,v.next.p)<.05);
    g.interact('KeyE');assert.equal(g.station,v.next);g.interact('KeyF');assert.equal(g.mode,'walk');
  }
});
test('Central entry, switch direction, metro courier and station transfer',()=>{
  const g=new Game(world);
  assert.equal(g.nearestStation.st.name,'Central');g.jobStart('metro');g.interact('KeyE');
  assert.equal(g.mode,'platform');g.interact('KeyQ');assert.equal(g.service.next.name,'Lakeview');
  g.interact('KeyQ');g.interact('KeyE');
  for(let i=0;i<1400&&!g.arrived;i++)g.step(dt,{...idle,fast:true});
  assert.equal(g.money,65);
  const hub=world.stations.find(s=>s.name==='Union');g.platform(hub);
  g.interact('KeyQ');g.interact('KeyQ');assert.equal(g.service.service.number,2);
});
test('all 217 bus legs on 21 lines reach their stops in a traffic-free simulation',()=>{
  assert.equal(world.busLines.length,21);assert.equal(world.busStops.length,217);
  const g=new Game(world);g.traffic.cars=[];
  for(const stop of world.busStops){
    g.board(stop);
    for(let i=0;i<(stop.len/3+90)*15&&!g.arrived;i++){g.busStep(1/15);g.time+=1/15;}
    assert.ok(g.arrived,`Bus ${stop.number} stop ${stop.id}`);
    assert.ok(dist(g.p,stop.next.p)<22);
    g.interact('KeyB');assert.equal(g.mode,'walk');
  }
});
