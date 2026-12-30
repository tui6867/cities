// Additional CS1 simulation layers for version 121034. Each reader starts at
// its own manager, so an unsupported optional layer cannot shift the network.
function check(ok,message) {
  if(!ok)throw new Error(message);
}
const cells=512*512;

function areas(s) {
  const count=s.b(),startTile=s.b(),grid=Array.from(s.array(1,25));
  const purchased=grid.map((order,id)=>({id,order})).filter(t=>t.order).sort((a,b)=>a.order-b.order);
  check(startTile<25 && purchased.length===count && purchased.every((t,i)=>t.order===i+1),'Invalid tile order');
  return {size:5,cellSize:1920,startTile,grid,purchased:purchased.map(t=>t.id)};
}

function resources(s) {
  const layer=()=>Array.from(s.array(1,cells));
  const ore=layer(),oil=layer(),sand=layer(),forest=layer();
  // Tree and fertility are separate compressed runs with complementary masks.
  const wooded=forest.reduce((count,v)=>count+(v!==0),0);
  const trees=s.array(1,wooded),fertile=s.array(1,cells-wooded);
  const tree=new Array(cells).fill(0),fertility=new Array(cells).fill(0);
  for(let i=0,a=0,b=0;i<cells;i++){
    if(forest[i])tree[i]=trees[a++];
    else fertility[i]=fertile[b++];
  }
  return {size:512,cellSize:33.75,layers:{ore,oil,sand,forest,tree,fertility,
    water:layer(),shore:layer(),pollution:layer(),burned:layer(),destroyed:layer()}};
}

function zoning(s,segments) {
  const ids=s.ids(4,49152),outOfBounds=[],bySegment=new Set(segments.map(a=>a[0]));
  // Hex preserves all 64 bits in JSON, including the high occupied cells.
  const mask=()=>s.d.getBigUint64(s.take(8)).toString(16).padStart(16,'0');
  const blocks=ids.map(([id,flags])=>{
    const buildIndex=s.u(),[x,y,z]=s.vector(),angle=s.f();
    check(Number.isFinite(angle),`Invalid angle for block ${id}`);
    if(Math.abs(x)>8640 || Math.abs(z)>8640 || y<0 || y>1024)outOfBounds.push(id);
    const valid=mask(),shared=mask(),occupied1=mask(),occupied2=mask(),zone1=mask(),zone2=mask();
    const segmentId=s.h();
    check(!segmentId || bySegment.has(segmentId),`Unknown segment ${segmentId} on block ${id}`);
    return {id,flags,buildIndex,x,y,z,angle,valid,shared,occupied1,occupied2,zone1,zone2,segmentId};
  });
  return {blocks,outOfBounds};
}

function districtGrid(s,flags) {
  const fields=s.array(1,cells*8);
  const primary=Array.from(fields.subarray(0,cells)),blends=[];
  for(let i=0;i<cells;i++){
    const alpha=fields[i+4*cells];
    check(flags[primary[i]] && alpha>0,'Unknown district or zero primary weight');
    if(alpha===255)continue;
    const weights=[i,alpha];
    let total=alpha;
    for(let j=1;j<4;j++){
      const id=fields[i+j*cells],weight=fields[i+(4+j)*cells];
      if(!weight)continue;
      check(flags[id] && weight<=alpha,'Invalid district blend');
      weights.push(id,weight);
      total+=weight;
    }
    check(total<=255,'Invalid district total');
    blends.push(weights);
  }
  return {flags:Array.from(flags),primary,blends};
}

function districts(s) {
  s.unique();s.b(); // airline name and airport panel flag
  const districtFlags=s.array(4,128),parkFlags=s.array(4,128);
  // Variable policy and economy records precede the two grids. Locate the
  // unpainted map margin, then require two full, flag-consistent grids and
  // exact alignment with the trailing guide references and next manager.
  const first=s.i;
  let attempts=0;
  for(let at=first;at<=s.bytes.length-2*cells*8/128;at++){
    if(s.bytes[at]!==255 || s.bytes[at-1]===255)continue;
    let run=1;
    while(s.bytes[at+run]===255 && run<128)run++;
    if(run<128)continue;
    if(++attempts>12)break;
    s.i=at;
    try {
      s.skip(1,cells*8,2);
      s.refs(19);
      if(s.i+12!==s.bytes.length)continue;
    }catch{continue;}
    s.i=at;
    return {size:512,cellSize:33.75,districts:districtGrid(s,districtFlags),parks:districtGrid(s,parkFlags)};
  }
  throw new Error('Could not verify district and park grids');
}

function waterState(s,water) {
  const n=1081;
  check(water.length===n*n,'Missing water height grid');
  s.skip(2,n*n);
  let wet=0,xCount=0,zCount=0;
  for(let i=0;i<water.length;i++){
    if(water[i])wet++;
    if(water[i] || (i%n<n-1 && water[i+1]))xCount++;
    if(water[i] || water[i+n])zCount++;
  }
  function summary(count,signed) {
    const values=s.array(2,count);
    let nonzero=0,min=Infinity,max=-Infinity;
    for(const raw of values){
      const v=signed?raw<<16>>16:raw;
      if(v)nonzero++;
      min=Math.min(min,v);max=Math.max(max,v);
    }
    return {count,nonzero,min:count?min:null,max:count?max:null};
  }
  const pollution=summary(wet,false),velocityX=summary(xCount,true),velocityZ=summary(zCount,true);
  const sources=Array.from({length:s.h()},(_,i)=>({
    id:i+1,input:s.vector(),output:s.vector(),type:s.h(),target:s.h(),water:s.u24(),
    pollution:s.u24(),inputRate:s.u24(),outputRate:s.u24(),flow:s.u24()
  }));
  const waveCount=s.h();
  s.take(waveCount*24);
  const seaLevel=s.f();
  check(Number.isFinite(seaLevel) && s.i+6===s.bytes.length,'Invalid water simulation trailer');
  return {pollution,velocityX,velocityZ,sources,waveCount,seaLevel};
}

function weather(s) {
  s.skip(2,128*128,3); // wind grid self, total and delta heights
  const result={};
  for(const key of ['windDirection','targetDirection','directionSpeed','temperature','targetTemperature',
    'temperatureSpeed','rain','targetRain','fog','targetFog','cloud','targetCloud','forceWeatherOn',
    'groundWetness','northernLights','targetNorthernLights','rainbow','targetRainbow']){
    result[key]=s.f();
    check(Number.isFinite(result[key]),`Invalid ${key}`);
  }
  return result;
}

function vehicles(s) {
  // Vehicle flags and flags2 are consecutive runs in one encoded array.
  const flags=s.array(4,16383*2);
  const active=flags.subarray(0,16383).filter(Boolean).length,parked=s.ids(2,32768).length;
  const names=s.prefabs(active+parked);
  const counts=list=>{
    const totals=Object.create(null);
    for(const name of list)totals[name]=(totals[name]||0)+1;
    return totals;
  };
  return {active,parked,activeTypes:counts(names.slice(0,active)),parkedTypes:counts(names.slice(active))};
}

function pipes(s,segments) {
  const conductivity=Array.from(s.array(1,256**2)),heating=Array.from(s.array(1,256**2));
  const n=conductivity.filter(Boolean).length,m=heating.filter(Boolean).length;
  for(let i=0;i<2;i++){
    s.skip(2,n,2);s.skip(2,m); // current pressures, then pulse groups
  }
  const valid=new Set(segments.map(a=>a[0]));
  const nearest=(mask,count)=>{
    const ids=s.array(2,count);
    check(ids.every(id=>!id || valid.has(id)),'Invalid closest pipe segment');
    let j=0;
    return mask.map(x=>x?ids[j++]:0);
  };
  return {size:256,conductivity,heating,closestPipe:nearest(conductivity,n),closestHeatingPipe:nearest(heating,m)};
}

export function readLayers(city,read) {
  city.areas=read('GameAreaManager',areas);
  city.resources=read('NaturalResourceManager',resources);
  city.zoning=read('ZoneManager',s=>zoning(s,city.segments));
  city.districts=read('DistrictManager',districts,null,'EventManager');
  city.instances=read('InstanceManager',s=>({customNameCount:s.u()}));
  city.waterState=read('WaterSimulation',s=>waterState(s,city.water),null,'InstanceManager');
  city.weather=read('WeatherManager',weather);
  city.vehicles=read('VehicleManager',vehicles);
  city.citizens=read('CitizenManager',s=>({occupiedRecords:s.array(4,1048575).filter(Boolean).length}));
  city.electricity=read('ElectricityManager',s=>({size:256,conductivity:Array.from(s.array(1,256**2))}));
  city.pipes=read('WaterManager',s=>pipes(s,city.segments));
}
