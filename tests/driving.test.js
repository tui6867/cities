import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {World,delta,dist,move,onEdge,stripCorners,stripHeight} from '../src/world.js';
import {Game} from '../src/sim.js';
import {CameraRig,CameraObstacles,clearance} from '../src/camera.js';
import {controls,groundCar,trafficPose,WHEELS,TIRE_RADIUS} from '../src/vehicle.js';
import {Batch,lining} from '../src/city.js';

const world=new World(JSON.parse(fs.readFileSync('BigDog.city.json')));
const dt=1/60,idle={turn:0,throttle:0,side:0};
const road=id=>world.roads.find(r=>r.id===id);
function game(segment=world.starts.Downtown){
  const g=new Game(world);
  g.traffic.limit=0;g.spawn(segment);
  return g;
}
const almost=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
const run=(g,frames,input={})=>{
  for(let i=0;i<frames;i++)g.drive(dt,{...idle,...input});
};

test('four tires hit the same triangles as the rendered road at five positions on every road',()=>{
  let tested=0;
  for(const seg of world.roads){
    for(const fraction of [.12,.35,.5,.75,.875]){
      const car=onEdge(seg.edges[0],seg.len*fraction);
      groundCar(world,car,world.nearest(car,25,seg,true));
      assert.ok([car.y,car.tilt,car.roll].every(Number.isFinite));
      for(const [i,point] of car.contacts.entries()){
        assert.equal(point.surface,'road',`segment ${seg.id}, sample ${fraction}`);
        const {side,forward}=WHEELS[i];
        almost(dist(point,move(car,side,forward)),0);
        tested++;
      }
    }
  }
  assert.equal(tested,53760);
  const a={x:0,y:1,z:0,yaw:0},b={x:1,y:3,z:-5,yaw:.3};
  const batch=new Batch({plain:{}});
  batch.strip(a,b,-3,3,0,0,0xffffff);
  const {idx,p}=batch.parts.get(batch.art.plain);
  const corners=stripCorners(a,b,-3,3);
  for(let k=0;k<6;k+=3){
    const centre={x:0,y:0,z:0};
    for(const i of idx.slice(k,k+3)){
      centre.x+=p[i*3]/3;centre.y+=p[i*3+1]/3;centre.z+=p[i*3+2]/3;
    }
    almost(stripHeight(centre,corners),centre.y);
  }
});

test('incline contact at rest, across a bridge joint and on crossing decks',()=>{
  const g=game(road(28859));
  const initial=g.car.tilt;
  assert.ok(initial>.2);
  run(g,60);almost(g.car.tilt,initial);
  let lift=0,deltaY=0,change=0;
  g.spawn(road(34293));
  const rig=new CameraRig();
  let eyeY=rig.update(g,dt).eye.y,velocity=0;
  for(let i=0;i<360;i++){
    const y=g.car.y;
    run(g,1,{throttle:1});
    lift=Math.max(lift,Math.abs(g.car.suspension.lift));
    deltaY=Math.max(deltaY,Math.abs(g.car.y-y));
    const {eye}=rig.update(g,dt);
    change=Math.max(change,Math.abs(eye.y-eyeY-velocity));
    velocity=eye.y-eyeY;eyeY=eye.y;
  }
  assert.equal(g.road.seg.id,29809);
  assert.ok(g.car.v*3.6>90,'assist should clear the bend at node 10525');
  assert.ok(change<.04,`abrupt camera motion at the bridge joint: ${change}`);
  assert.ok(lift>0&&lift<=.048);
  assert.ok(deltaY<.2,`bridge height jump: ${deltaY}`);
  const deck=world.starts.Expressway,mid=onEdge(deck.edges[0],deck.len/2);
  const r=world.nearest(mid,25,deck,true);
  const fake=Object.create(world);
  const near=world.grid.near(mid,25);
  const upper=near.filter(q=>q.seg===deck).map(q=>({
    seg:{...deck,id:-1,a:{},b:{}},a:{...q.a,y:q.a.y+1},b:{...q.b,y:q.b.y+1}
  }));
  fake.grid={near:()=>[...upper,...near]};
  const points=fake.wheelContacts([{x:mid.x,z:mid.z}],r);
  assert.equal(points[0].roadId,deck.id);
  almost(points[0].y,mid.y,.02);
});

test('nearby traffic fits both directions of a steep deck without altering its path',()=>{
  const seg=road(28859);
  for(const edge of seg.edges){
    const d=edge.len/2,p=onEdge(edge,d),before={...p};
    for(const bus of [true,false]){
      const pose=trafficPose(world,{edge,d},p,true,bus);
      assert.ok((edge.rev?-1:1)*pose.tilt>.2);
      assert.ok(pose.contacts.every(pt=>pt.roadId===seg.id&&pt.surface==='road'));
      assert.deepEqual(p,before);
    }
  }
});

test('launch, progressive power, hard stops and reverse delay',()=>{
  const g=game(world.starts.Expressway);
  run(g,60,{throttle:1});
  assert.ok(g.car.v>7);
  const first=g.car.v;
  run(g,60,{throttle:1});
  assert.ok(g.car.v-first<first);
  const spin=g.car.spin;
  assert.notEqual(spin,0);
  let steps=0;
  while(g.car.v>0&&steps++<120)run(g,1,{throttle:-1});
  assert.equal(g.car.v,0);
  run(g,12,{throttle:-1});assert.equal(g.car.v,0);
  run(g,12,{throttle:-1});assert.ok(g.car.v<0);assert.equal(g.car.gear,-1);
  const before={...g.car};
  run(g,1,{throttle:-1});
  almost(g.car.spin-before.spin,Math.hypot(dist(before,g.car),before.y-g.car.y)/TIRE_RADIUS);
  run(g,120,{brake:true,throttle:1});
  assert.equal(g.car.v,0);
  run(g,1,{throttle:1});assert.ok(g.car.v>0);
});

test('gravel reduces drive, braking and lateral grip; steering recenters quickly',()=>{
  const g=game();
  const sample=(seg,v,input)=>{
    const car={...g.car,v,steer:1};
    const yawRate=controls(car,{seg,gap:1},{...idle,...input},false,dt);
    return {...car,yawRate};
  };
  const paved=world.starts.Downtown,dirt=road(19698);
  assert.ok(sample(paved,0,{throttle:1}).v>sample(dirt,0,{throttle:1}).v);
  assert.ok(sample(paved,20,{brake:true}).v<sample(dirt,20,{brake:true}).v);
  assert.ok(sample(paved,24,{turn:1}).yawRate>sample(dirt,24,{turn:1}).yawRate);
  assert.ok(sample(paved,5,{turn:1}).wheelAngle>sample(paved,24,{turn:1}).wheelAngle);
  run(g,20,{turn:1});assert.ok(g.car.wheelAngle>.45);
  run(g,25);assert.equal(g.car.steer,0);
});

test('camera damps height and grade separately, ignores chassis roll and widens at speed',()=>{
  const g=game(),rig=new CameraRig();
  const start=rig.update(g,dt),before=rig.distance;
  g.p.y+=.5;g.p.tilt+=.2;g.p.suspension.roll=1;g.p.roll=1;
  const next=rig.update(g,dt);
  assert.ok(rig.floor>g.p.y-.5&&rig.floor<g.p.y-.3);
  assert.ok(Math.abs(start.eye.y-next.eye.y)<.2);
  assert.ok(Math.abs(next.target.y-next.eye.y-(start.target.y-start.eye.y))<.02);
  g.car.v=38;
  for(let i=0;i<120;i++)rig.update(g,dt);
  assert.ok(rig.distance>before+1&&rig.fov>start.fov);
  g.rotateView(110,58);
  const {look,pitch}=g;
  for(let i=0;i<240;i++)rig.update(g,dt);
  assert.equal(g.look,look);assert.equal(g.pitch,pitch);
  g.recenter();assert.equal(g.look,0);assert.equal(g.pitch,0);
  g.view=1;const first=rig.update(g,dt);
  assert.ok(dist(first.eye,g.p)<.5);assert.ok(rig.hideVehicle);
  rig.views[1].fov=80;g.view=2;rig.update(g,dt);
  assert.equal(rig.views[2].fov,56);assert.ok(rig.distance>before);
});

test('camera collision checks exterior walls, the rendered tunnel shell and gradual recovery',()=>{
  const g=game(),rig=new CameraRig();
  const wall=new Batch({plain:{}});wall.solid=true;wall.obstacles=new CameraObstacles();
  const origin={x:g.p.x,y:g.p.y,z:g.p.z,yaw:g.p.yaw};
  wall.box(move(origin,0,-4),10,9,1,0xffffff);
  const limited=rig.update(g,dt,[wall.obstacles]);
  assert.ok(dist(limited.eye,g.p)<3.5&&dist(limited.eye,g.p)>2.8);
  const arm=rig.arm;
  rig.update(g,dt);
  assert.ok(rig.arm>arm&&rig.arm<1);
  for(let i=0;i<90;i++)rig.update(g,dt);
  assert.ok(rig.arm>.99);
  const tunnel=new Batch({plain:{},bright:{}});
  tunnel.solid=true;tunnel.obstacles=new CameraObstacles();
  const p={x:0,y:0,z:0,yaw:0,d:0};
  lining(tunnel,move(p,0,-14),move(p,0,14),5,true);
  const clip=eye=>clearance({...p,y:1.5},eye,[tunnel.obstacles]);
  assert.ok(clip({x:0,y:8,z:8})<.7);
  assert.ok(clip({x:8,y:2,z:0})<.625);
  assert.equal(clip({x:0,y:3,z:9}),1);
});

test('Union platform changes preserve a free look across levels and while walking',()=>{
  const g=game(),station=world.stations.find(s=>s.name==='Union');
  g.quickStation(station);
  g.rotateView(-271,35);
  const yaw=g.gaze,pitch=g.pitch,heights=new Set();
  g.interact('KeyE');
  for(let i=0;i<3;i++){
    heights.add(g.p.y);
    for(let j=0;j<60;j++)g.step(dt,{...idle,throttle:1,side:-1});
    almost(delta(yaw,g.gaze),0);almost(g.pitch,pitch);
    g.interact('KeyQ');
  }
  assert.equal(heights.size,2);
  g.interact('KeyE');
  assert.equal(g.mode,'ride');almost(delta(yaw,g.gaze),0);almost(g.pitch,pitch);
});

test('mouse orientation survives walking, platforms, boarding, alighting and bus stops',()=>{
  const g=game(),rig=new CameraRig();
  g.interact('KeyF');g.rotateView(240,-83);
  const yaw=g.gaze,pitch=g.pitch;
  const check=expected=>{
    const {eye,target}=rig.update(g,dt);
    almost(delta(expected,Math.atan2(target.x-eye.x,eye.z-target.z)),0);
    almost(target.y-eye.y,Math.sin(pitch));
  };
  check(yaw);
  for(const key of ['KeyE','KeyQ','KeyQ','KeyE']){
    g.interact(key);g.step(dt,idle);check(yaw);
  }
  assert.equal(g.mode,'ride');
  g.rotateView(600,0);const turned=g.gaze;
  g.step(dt,idle);check(turned);
  g.travel=g.service.route.len;g.wait=0;g.step(dt,idle);
  const arrival=g.gaze;
  g.interact('KeyE');check(arrival);
  g.interact('KeyF');check(arrival);
  assert.equal(g.mode,'walk');
  const stop=world.busStops[0];
  g.quickBus(stop);g.rotateView(123,-15);
  const gaze=g.gaze;
  g.board(stop);almost(delta(gaze,g.gaze),0);
  g.arrived=true;g.interact('KeyB');almost(delta(gaze,g.gaze),0);
});
