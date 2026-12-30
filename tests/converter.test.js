import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {unpack,convert} from '../src/crp.js';
import {readTrafficRecords} from '../src/tmpe.js';
import {World} from '../src/world.js';

const bytes=fs.readFileSync('BigDog.crp'),pkg=unpack(bytes);
const sha256=data=>createHash('sha256').update(data).digest('hex');
const original=sha256(bytes);
const city=convert(pkg);
const world=new World(city);

test('format 2 preserves the complete BigDog format 1 projection and input bytes',()=>{
  assert.equal(city.format,2);
  assert.deepEqual(city.warnings,[]);
  const {name,source,version,warnings,laneCount,transit,trees,terrain,water}=city;
  const prefix=rows=>rows.map(row=>row.slice(0,-1));
  const legacy={format:1,name,source,version,warnings,nodes:prefix(city.nodes),segments:prefix(city.segments),
    laneCount,buildings:prefix(city.buildings),transit,trees,terrain,water};
  // SHA-256 of the workspace's original BigDog.city.json before this migration.
  assert.equal(sha256(JSON.stringify(legacy)),'500e07ae4d0d77f4fd91b3ff50ede05be95ea336fb0805973128000681d889b9');
  const old=new World(legacy);
  assert.equal(old.roads.length,world.roads.length);
  assert.deepEqual(old.segmentLanes(21591),[]);
  assert.equal(old.resourceAt({x:0,z:0},'ore'),null);
  assert.equal(old.treeType(0),null);
  assert.throws(()=>new World({format:3}),/Unsupported city format/);
  assert.equal(sha256(bytes),original);
  assert.equal(sha256(fs.readFileSync('BigDog.crp')),original);
});

test('lane chains partition every saved lane exactly once and preserve 3D tangents',()=>{
  const visited=new Set();
  let chains=0;
  for(const segment of city.segments){
    const [id,start,end]=segment,links=segment[11];
    const lanes=world.segmentLanes(id);
    if(lanes.length)chains++;
    assert.equal(links.firstLane,lanes[0]?.id??0);
    for(const lane of lanes){
      assert.ok(!visited.has(lane.id));
      visited.add(lane.id);
      assert.equal(lane.segmentId,id);
      assert.ok(lane.flags);
    }
    for(const dir of [links.startDirection,links.endDirection]){
      assert.equal(dir.length,3);
      assert.ok(dir.every(Number.isFinite));
    }
    for(const node of [start,end])assert.ok(world.nodes.get(node).links.segmentIds.includes(id));
  }
  assert.equal(chains,5283);
  assert.equal(visited.size,19152);
  assert.equal(visited.size,city.lanes.length);
  assert.ok(world.roads.every(r=>r.links.firstLane));
  assert.equal(world.roads.filter(r=>r.links.startDirection[1] || r.links.endDirection[1]).length,2039);
  assert.equal(world.segmentsById.get(21591)[11].endDirection[1],-.14428745210170746);
  assert.deepEqual(world.segmentLanes(21591).map(l=>l.id),[246972,4248,204927,230855]);
});

test('the converter rejects cyclic and dangling links before constructing a world',()=>{
  const raw=Buffer.from(pkg.entries[0].raw);
  const altered={...pkg,entries:[{...pkg.entries[0],raw},...pkg.entries.slice(1)]};
  const prefix=Buffer.alloc(24);
  for(let i=0;i<8;i++)prefix.writeUIntBE(city.lanes[i].nextLane,3*i,3);
  const offset=raw.indexOf(prefix);
  assert.ok(offset>=0);
  raw.writeUIntBE(city.lanes[0].id,offset,3);
  assert.throws(()=>convert(altered),/Cyclic or shared lane/);
  raw.writeUIntBE(0xffffff,offset,3);
  assert.throws(()=>convert(altered),/Missing lane/);
});

test('building associations distinguish station network nodes, node buildings and road access',()=>{
  assert.equal(world.buildingsById.get(4361)[9].subBuilding,7554);
  const hub=world.buildingNodes(4361);
  assert.equal(hub.length,113);
  assert.equal(hub.find(n=>n.id===20620).buildingId,48572);
  assert.equal(city.buildings.flatMap(b=>world.buildingNodes(b[0])).length,526);
  for(const node of world.nodes.values()){
    if(node.buildingId)assert.ok(world.buildingsById.has(node.buildingId));
    if(node.links.laneId)assert.ok(world.lanesById.has(node.links.laneId));
  }
  for(const rec of city.buildings){
    const l=rec[9];
    if(l.accessSegment)assert.ok(world.segmentsById.has(l.accessSegment));
    if(l.subBuilding)assert.ok(world.buildingsById.has(l.subBuilding));
    if(l.waterSource)assert.equal(city.waterState.sources[l.waterSource-1].id,l.waterSource);
  }
});

test('TM:PE configuration resolves to the network, including nested phases and nullable flags',()=>{
  const t=city.tmpe.config;
  assert.equal(city.tmpe.versionInfo.assemblyVersion._Major,11);
  assert.equal(city.tmpe.options.length,61);
  assert.deepEqual([t.LaneConnections.length,t.LaneArrows.length,t.LaneSpeedLimits.length,
    t.CustomPrioritySegments.length,t.SegmentNodeConfs.length,t.TimedLights.length],[33,43,179,18,7,1]);
  for(const l of [...t.LaneArrows,...t.LaneSpeedLimits])assert.ok(world.lanesById.has(l.laneId));
  for(const c of t.LaneConnections){
    const segment=id=>world.segmentsById.get(world.lanesById.get(id).segmentId);
    const node=segment(c.sourceLaneId)[c.sourceStartNode?1:2];
    assert.ok(segment(c.targetLaneId).slice(1,3).includes(node));
  }
  for(const x of t.CustomPrioritySegments)
    assert.ok(world.nodes.get(x.nodeId).links.segmentIds.includes(x.segmentId));
  assert.equal(t.SegmentNodeConfs[0].endNodeFlags.pedestrianCrossingAllowed,false);
  assert.equal(t.SegmentNodeConfs[0].endNodeFlags.uturnAllowed,null);
  const timed=t.TimedLights[0];
  assert.equal(timed.nodeId,16799);
  assert.deepEqual(timed.timedSteps.map(s=>[s.minTime,s.maxTime]),[[3,8],[3,8],[3,8]]);
  for(const step of timed.timedSteps){
    assert.equal(step.segmentLights.length,3);
    for(const {key,value} of step.segmentLights){
      assert.equal(value.segmentId,key);
      assert.ok(value.customLights.length);
      assert.ok(world.nodes.get(timed.nodeId).links.segmentIds.includes(key));
    }
  }
});

test('scenery prefab indices, rotations and purchased area order survive export',()=>{
  assert.equal(city.treeTypes.length,city.trees.length/2);
  assert.ok(city.treeTypes.every(i=>!!city.treePrefabs[i]));
  assert.equal(new Set(city.treeTypes).size,24);
  assert.equal(world.treeType(0),'Alder01');
  assert.equal(city.props.length,11216);
  assert.equal(new Set(city.props.map(p=>p[4])).size,49);
  assert.equal(city.props.filter(p=>p[4].startsWith('Rock ')).length,10520);
  const [id,x,z,angle,type,flags,turn]=city.props[0];
  assert.deepEqual([id,x,z,type,flags,turn],[2,-2479.833984375,407.900390625,'Rock 05',1,6442]);
  assert.equal(angle,turn*Math.PI/32768);
  assert.deepEqual(city.areas.purchased,[12,13,18,17,14,8]);
  assert.deepEqual(world.areaAt({x:0,z:0}),{id:12,order:1});
  assert.deepEqual(world.areaAt({x:1920,z:-1920}),{id:18,order:3});
  assert.equal(world.areaAt({x:5000,z:0}),null);
});

test('resource grids reconstruct the forest mask and align with water, trees and landfills',()=>{
  const {layers}=city.resources;
  assert.equal(Object.keys(layers).length,11);
  for(const a of Object.values(layers))assert.equal(a.length,512**2);
  const counts=new Uint32Array(512**2);
  for(let i=0;i<city.trees.length;i+=2){
    const col=Math.floor(256+city.trees[i]/128),row=Math.floor(256-city.trees[i+1]/128);
    counts[row*512+col]++;
  }
  let matching=0,treeCount=0;
  for(let i=0;i<counts.length;i++){
    assert.equal(layers.forest[i]?layers.fertility[i]:layers.tree[i],0);
    if(layers.forest[i])treeCount+=counts[i];
    const row=Math.round(540+((i>>9)-255.5)*33.75/16),col=Math.round(540+((i%512)-255.5)*33.75/16);
    if(!!layers.water[i]===(city.water[row*1081+col]>64))matching++;
  }
  assert.ok(treeCount>city.treeTypes.length*.95);
  assert.ok(matching>counts.length*.97);
  for(const [,x,,z] of city.buildings.filter(b=>b[8]==='Landfill Site'))
    assert.equal(world.resourceAt({x,z},'pollution'),255);
  assert.equal(world.resourceAt({x:9000,z:0},'ore'),null);
});

test('districts and raw zoning blocks preserve associations and flag unusable coordinates',()=>{
  const {districts,parks}=city.districts;
  assert.equal(new Set(districts.primary).size,8);
  assert.equal(districts.blends.length,2167);
  assert.ok(parks.primary.every(id=>id===0));
  const [,x,,z]=world.buildingsById.get(8);
  assert.equal(world.districtAt({x,z}),122);
  assert.equal(world.districtAt({x,z},true),0);
  assert.equal(city.zoning.blocks.length,4744);
  assert.deepEqual(city.zoning.outOfBounds,[816,2339,16787,27965]);
  for(const block of city.zoning.blocks){
    assert.ok(world.segmentsById.get(block.segmentId)[11].zoneBlocks.includes(block.id));
    assert.match(block.valid,/^[0-9a-f]{16}$/);
  }
});

test('additional manager snapshots have consistent counts and units',()=>{
  assert.equal(city.instances.customNameCount,0);
  assert.equal(city.waterState.sources.length,38);
  assert.equal(city.waterState.seaLevel,45);
  assert.equal(city.waterState.velocityX.count,540316);
  assert.equal(city.waterState.velocityZ.count,541427);
  assert.equal(city.waterState.pollution.count,city.water.filter(Boolean).length);
  assert.ok(Math.abs(city.weather.temperature-22.69)<.01);
  assert.equal(city.citizens.occupiedRecords,50112);
  assert.deepEqual([city.vehicles.active,city.vehicles.parked],[7387,3547]);
  assert.equal(city.electricity.conductivity.filter(Boolean).length,6304);
  assert.equal(city.pipes.conductivity.filter(Boolean).length,7612);
  assert.ok(city.pipes.closestPipe.every(id=>!id || world.segmentsById.get(id)[10]==='Water Pipe'));
});

test('malformed optional data stays isolated and a save without TM:PE still converts',()=>{
  const raw=Buffer.from(pkg.entries[0].raw);
  const altered={...pkg,entries:[{...pkg.entries[0],raw},...pkg.entries.slice(1)]};
  const start=raw.indexOf('TrafficManager.Configuration');
  assert.ok(start>0);
  raw[start]^=1;
  const damaged=convert(altered);
  assert.match(damaged.warnings.join(' '),/TM:PE config/);
  assert.equal(damaged.tmpe.config,undefined);
  assert.equal(damaged.lanes.length,19152);
  // BigDog's extension records sit between these two fixture offsets.
  raw.fill(0,3282,29918);
  assert.equal(convert(altered).tmpe,null);
  assert.throws(()=>readTrafficRecords(Uint8Array.of(0)),/record length/);
});
