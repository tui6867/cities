// CS1 package directory (little endian) and simulation stream (big endian).
// No deserialization into executable classes, mods or game libraries.
import {readTrafficRecords} from './tmpe.js';
import {readLayers} from './layers.js';

export const CITY_FORMAT=2;
const utf8 = new TextDecoder();
function check(ok, message) {
  if (!ok) throw new Error(message);
}
function find(bytes, seq, from = 0) {
  const end = bytes.length - seq.length;
  for (let i = bytes.indexOf(seq[0], from); i >= 0 && i <= end; i = bytes.indexOf(seq[0],i+1)) {
    let j = 1;
    while (j < seq.length && bytes[i+j] === seq[j]) j++;
    if (j === seq.length) return i;
  }
  return -1;
}
class Stream {
  constructor(bytes, start = 0, little = false) {
    this.bytes = bytes;
    this.d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.i = start;
    this.le = little;
  }
  take(n) {
    const i = this.i;
    this.i += n;
    check(this.i <= this.bytes.length, `Truncated stream at byte ${i}`);
    return i;
  }
  b() { return this.bytes[this.take(1)]; }
  h() { return this.d.getUint16(this.take(2),this.le); }
  u24() { return this.h()*256+this.b(); }
  u() { return this.d.getUint32(this.take(4),this.le); }
  f() { return this.d.getFloat32(this.take(4),this.le); }
  size() {
    const n = Number(this.d.getBigUint64(this.take(8),true));
    check(Number.isSafeInteger(n), 'Invalid 64-bit size');
    return n;
  }
  text() {
    let n = 0;
    for (let k=0;k<35;k+=7) {
      const c = this.b();
      n += (c&127)*2**k;
      if (!(c&128)) {
        check(n <= 1048576, 'Oversized package string');
        return utf8.decode(this.bytes.subarray(this.take(n),this.i));
      }
    }
    throw new Error('Bad string length');
  }
  unique() {
    const first = this.b();
    if (first===255) return '';
    const len = ((first&127)<<16)+this.h();
    check(len < 65536, `Invalid simulation string at ${this.i-3}`);
    let code = 128, s='';
    for (let i=0;i<len;i++) {
      code = first&128 ? (code+this.b())&255 : (code+this.h())&65535;
      s += String.fromCharCode(code);
    }
    return s;
  }
  refs(n) {
    while (n--) {
      const c = this.b();
      if (c===255) continue;
      if (c===254 && this.bytes[this.i]===254) { this.i++; this.unique(); }
      else this.take(2);
    }
  }
  shared() {
    const c=this.b();
    if(c===254) this.unique();
    else if(c!==255) this.take(1);
  }
  // Runs encode absolute values, second differences, or constant differences.
  array(width, count, skip=false) {
    const start = this.i;
    const out = skip ? null : new ([,Uint8Array,Uint16Array,,Uint32Array][width])(count);
    const mask = width===1 ? 255 : width===2 ? 65535 : -1;
    let p=0, v=0, delta=0;
    while (p<count) {
      const tag=this.b();
      const mode = tag>=128 ? 2 : width!==1 && tag>=64 ? 1 : 0;
      const n = tag+1-mode*64;
      check(p+n<=count, `Bad ${width}-byte run at ${this.i-1} (${p}+${n} of ${count}, start ${start})`);
      if (skip) {
        this.take(mode===2 ? 0 : n*width/(mode+1));
        p+=n;
        continue;
      }
      for (let j=0;j<n;j++) {
        if(!mode) {
          const next = width===1 ? this.b() : width===2 ? this.h() : this.u();
          delta = (next-v)&mask;
        } else if(mode===1) {
          delta += width===2 ? this.d.getInt8(this.take(1)) : this.d.getInt16(this.take(2));
        }
        v=(v+delta)&mask;
        out[p++]=v;
      }
    }
    return out;
  }
  skip(width,count,times=1) { while(times--) this.array(width,count,true); }
  ids(width,n,stride=1) {
    const a=this.array(width,(n-1)*stride), ids=[];
    for(let i=0;i<a.length;i+=stride) if(a[i]) ids.push([i/stride+1,a[i]]);
    return ids;
  }
  palette(n,extra=0) {
    const indexes=this.array(2,n+extra);
    const names=Array.from({length:this.h()},()=>this.unique());
    return {indexes:indexes.subarray(0,n),names};
  }
  prefabs(n,extra=0) {
    const {indexes,names}=this.palette(n,extra);
    return Array.from(indexes,i=>names[i]||'');
  }
  vector() {
    const p=[this.f(),this.f(),-this.f()];
    check(p.every(Number.isFinite),`Non-finite vector at ${this.i-12}`);
    return p;
  }
  xyz() {
    const p=this.vector();
    check(p.every(v=>Math.abs(v)<100000),`Invalid coordinates at ${this.i-12}`);
    return p.map(v=>Math.round(v*1000)/1000);
  }
}

export function unpack(bytes) {
  const s=new Stream(bytes,0,true);
  check(s.u()===0x50415243,'Expected a Cities: Skylines 1 CRP package (CRAP signature).');
  const version=s.h();
  check(version>=6 && version<=12, `Unsupported CRP version ${version}`);
  const name=s.text();
  s.text();
  const revision=s.u(), main=s.text(), count=s.u(), base=s.size();
  check(count<=65536 && base<=bytes.length,'Invalid package directory');
  const entries=[];
  for(let i=0;i<count;i++) {
    const name=s.text(), checksum=s.text(), type=s.u(), offset=base+s.size(), size=s.size();
    check(offset+size<=bytes.length,'Entry extends beyond package');
    const raw=bytes.subarray(offset,offset+size);
    const entry={name,checksum,type,offset,size,raw};
    if (type===3) {
      const png=find(raw,[137,80,78,71,13,10,26,10]);
      if (png>=0) entry.png=raw.subarray(png);
    }
    if (raw[0]===0 && raw[1]>=32 && raw[1]<128)
      entry.className=utf8.decode(raw.subarray(2,2+raw[1])).split(',')[0];
    entries.push(entry);
  }
  check(s.i<=base, 'Package entries overlap directory');
  return {name,version,revision,main,entries};
}
function stringToken(name) {
  let prev=128;
  const token=[128,0,name.length];
  for(const c of name) { const next=c.charCodeAt(0); token.push((next-prev)&255); prev=next; }
  return token;
}
function section(data,name,next) {
  const token=[254,...stringToken(name)];
  const i=find(data,token);
  check(i>=0,`Missing ${name} marker`);
  const start=i+token.length;
  if(!next)return new Stream(data,start);
  const end=find(data,[254,...stringToken(next)],start);
  check(end>=start+2,`Missing ${next} boundary`);
  // The following manager reference has a two-byte type ID before the marker.
  return new Stream(data.subarray(start,end-2));
}
function networks(s) {
  const lanes=s.ids(2,262144).map(([id,flags])=>({id,flags,nextLane:s.u24(),segmentId:0}));
  for(const key of ['reservedPrev','reservedNext','reservedFrame','lastReserveID']){
    const values=s.array(key==='lastReserveID'?2:1,lanes.length);
    lanes.forEach((lane,i)=>lane[key]=values[i]);
  }
  const byId=new Map(lanes.map(l=>[l.id,l]));
  const nodeFlags=s.array(4,32767*2), ids=[];
  for(let i=0;i<nodeFlags.length;i+=2)if(nodeFlags[i])ids.push(i/2+1);
  const n=ids.length;
  s.skip(8,2*n); s.skip(1,n); s.skip(2,2*n);
  const nodes=ids.map(id=>{
    const pos=s.xyz(), count=s.b();
    check(count<=8,'Invalid node degree');
    const segmentIds=Array.from({length:count},()=>s.h());
    const buildIndex=s.u(),building=s.h();
    const links={segmentIds,buildIndex,flags2:nodeFlags[2*id-1],nextBuildingNode:s.h(),
      laneId:s.u24(),laneOffset:s.b(),elevation:s.b(),heightOffset:s.b(),connectCount:s.b(),eventRoute:s.h()};
    return [id,...pos,nodeFlags[2*id-2],building,null,links];
  });
  const segIds=s.ids(4,36864), m=segIds.length;
  const flags2=s.array(4,36863);
  s.skip(8,2*m);
  const lights=s.array(4,2*m);
  s.skip(1,m,3); s.skip(2,m); s.skip(1,m,2);
  const segments=segIds.map(([id,flags],i)=>{
    const buildIndex=s.u(),modifiedIndex=s.u(),firstLane=s.u24(),pathId=s.u24();
    for(let laneId=firstLane;laneId;){
      const lane=byId.get(laneId);
      check(lane,`Missing lane ${laneId} on segment ${id}`);
      check(!lane.segmentId,`Cyclic or shared lane ${laneId} on segment ${id}`);
      lane.segmentId=id;
      laneId=lane.nextLane;
    }
    const startDirection=s.vector(),endDirection=s.vector(),a=s.h(),b=s.h();
    const zoneBlocks=[s.h(),s.h(),s.h(),s.h()],trafficBuffer=s.h();
    const density=s.b(), seed=s.h();
    const links={buildIndex,modifiedIndex,firstLane,pathId,startDirection,endDirection,zoneBlocks,
      flags2:flags2[id-1],trafficBuffer,trafficLights:[lights[2*i],lights[2*i+1]],
      overridePathLimit:!!s.b(),customTree:!!s.b(),leftFence:!!s.b(),rightFence:!!s.b(),
      eventRoute:s.h(),nextEventSegment:s.h()};
    // Keep format 1's millimetre-rounded X/Z columns for the existing renderer.
    const [dx,dz,ex,ez]=[startDirection[0],startDirection[2],endDirection[0],endDirection[2]]
      .map(v=>Math.round(v*1000)/1000);
    return [id,a,b,flags,dx,dz,ex,ez,density,seed,null,links];
  });
  const names=s.prefabs(n+m,s.h()+s.h());
  const valid=new Set(nodes.map(a=>a[0]));
  segments.forEach((seg,i)=>{
    check(valid.has(seg[1]) && valid.has(seg[2]),`Bad link ${seg[0]}`);
    seg[10]=names[n+i];
  });
  nodes.forEach((node,i)=>node[6]=names[i]);
  check(segments.some(a=>a[10]),'No network prefabs found');
  return {nodes,segments,lanes,laneCount:lanes.length};
}
function buildings(s) {
  const ids=s.ids(4,49152), n=ids.length;
  const flags2=s.array(4,49151);
  const extra=s.h()+s.h();
  const names=s.prefabs(n,extra);
  s.refs(extra+71);
  s.take(32);
  s.skip(8,2*n);
  const netNode=s.array(2,n),subBuilding=s.array(2,n),waterSource=s.array(2,n);
  s.skip(2,n,10);
  s.skip(1,n,15); s.skip(1,n*11); s.skip(1,n);
  const w=s.array(1,n), l=s.array(1,n);
  s.skip(1,n,9);
  const levels=s.array(1,n);
  s.skip(4,n,2);
  const access=s.array(2,n),eventAccess=s.array(2,n);
  s.skip(4,n); s.skip(2,n,4);
  s.skip(1,n,5); s.skip(2,n);
  for(let j=0;j<2;j++) for(let k=s.h();k;k--) {s.take(2);s.shared();}
  return ids.map(([id,flags],i)=>{
    const buildIndex=s.u();
    const p=s.xyz(),angle=s.f();
    s.take(4);
    check(Number.isFinite(angle),`Bad building angle ${id}`);
    const links={flags,flags2:flags2[id-1],buildIndex,netNode:netNode[i],subBuilding:subBuilding[i],
      waterSource:waterSource[i],accessSegment:access[i],eventAccessSegment:eventAccess[i]};
    return [id,...p, +(angle%(2*Math.PI)).toFixed(4),w[i],l[i],levels[i],names[i],links];
  });
}
function trees(s) {
  const n=s.ids(2,262144).length;
  const {indexes,names}=s.palette(n);
  check(indexes.every(i=>i<names.length),'Invalid vegetation prefab index');
  const x=s.array(2,n), z=s.array(2,n);
  const result=[];
  for(let i=0;i<n;i++) result.push(x[i]<<16>>16, -(z[i]<<16>>16));
  return {trees:result,treeTypes:Array.from(indexes),treePrefabs:names};
}
function props(s) {
  const ids=s.ids(2,65536),n=ids.length,names=s.prefabs(n);
  const x=s.array(2,n),z=s.array(2,n),angle=s.array(2,n);
  const position=v=>(v<<16>>16)*.263671875;
  // CS1 reconstructs prop Y on load. Keep the unsigned turn for exact round trips.
  return ids.map(([id,flags],i)=>[id,position(x[i]),-position(z[i]),angle[i]*Math.PI/32768,names[i],flags,angle[i]]);
}
function transit(s) {
  const ids=s.ids(4,256), extra=s.h(), names=s.prefabs(ids.length,extra);
  s.refs(extra);
  s.take(34);
  return ids.map(([id],i)=>{
    const number=s.h(), first=s.h(), color=[s.b(),s.b(),s.b()];
    s.take(4);
    const length=s.f();
    s.take(3+8*9);
    check(length>=0 && length<1e6 && first<32768,'Invalid transport line');
    return {id,number,first,color,length:Math.round(length),type:names[i]};
  });
}
function trafficManager(data,city) {
  // SerializableDataExtension entries precede the built-in manager sections.
  const end=find(data,[254,...stringToken('GameAreaManager')]);
  const extensions=end<0?data:data.subarray(0,end);
  const result={};
  for(const [name,key] of [['TrafficManager_v1.0','config'],['TrafficManager_VersionInfo_v1.0','versionInfo'],['TMPE_Options','options']]){
    const token=stringToken(name),at=find(extensions,token);
    if(at<0)continue;
    try {
      const s=new Stream(extensions,at+token.length);
      const size=s.u24();
      const bytes=extensions.subarray(s.take(size),s.i);
      if(key==='options')result.options=Array.from(bytes);
      else if(key==='versionInfo')result.versionInfo=readTrafficRecords(bytes,'TrafficManager.State.VersionInfoConfiguration').VersionInfo;
      else result.config=readTrafficRecords(bytes);
    }catch(err){city.warnings.push(`TM:PE ${key}: ${err.message}`);}
  }
  if(result.config) {
    const lanes=new Set(city.lanes.map(l=>l.id)),segments=new Set(city.segments.map(s=>s[0])),nodes=new Set(city.nodes.map(n=>n[0]));
    const missing=new Set();
    function validate(value) {
      if(!value || typeof value!=='object')return;
      for(const [key,id] of Object.entries(value)){
        const ids=key==='nodeId'?nodes:key==='segmentId'?segments:/^(laneId|sourceLaneId|targetLaneId)$/.test(key)?lanes:null;
        if(ids && id && !ids.has(id))missing.add(`${key} ${id}`);
        if(typeof id==='object')validate(id);
      }
    }
    validate(result.config);
    if(missing.size)city.warnings.push(`TM:PE: ${missing.size} unresolved references (${[...missing].slice(0,3).join(', ')})`);
  }
  return Object.keys(result).length?result:null;
}
export function convert(pkg) {
  const data=pkg.entries.find(e=>e.type===52 && e.name.endsWith('_Data'))?.raw;
  const meta=pkg.entries.find(e=>e.type===101)?.raw;
  check(data && meta,'This package has no CS1 city save. Individual assets and maps cannot supply a city network.');
  const version=new Stream(data).u();
  const at=find(meta,new TextEncoder().encode('cityName'));
  const city={format:CITY_FORMAT,name:at>=0?new Stream(meta,at+8,true).text():pkg.main,source:pkg.name,version,warnings:[]};
  if(version!==121034) city.warnings.push(`Unverified simulation version ${version}`);
  Object.assign(city,networks(section(data,'NetManager')));
  const orphans=city.lanes.filter(l=>!l.segmentId).length;
  if(orphans)city.warnings.push(`${orphans} lanes without a parent segment`);
  const optional=(manager,parse,fallback=null,next)=>{
    try {return parse(section(data,manager,next));}
    catch(err) {city.warnings.push(`${manager}: ${err.message}`);return fallback;}
  };
  city.buildings=optional('BuildingManager',buildings,[]);
  city.transit=optional('TransportManager',transit,[]);
  Object.assign(city,optional('TreeManager',trees,{trees:[],treeTypes:[],treePrefabs:[]}));
  city.props=optional('PropManager',props,[]);
  city.terrain=optional('TerrainManager',s=>Array.from(s.array(2,1081*1081)),[]);
  city.water=optional('WaterSimulation',s=>Array.from(s.array(2,1081*1081)),[]);
  city.tmpe=trafficManager(data,city);
  if(version===121034)readLayers(city,optional);
  return city;
}
