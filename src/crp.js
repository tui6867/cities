// CS1 package directory (little endian) and simulation stream (big endian).
// No deserialization into executable classes, mods or game libraries.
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
  prefabs(n,extra=0) {
    const indexes=this.array(2,n+extra);
    const names=Array.from({length:this.h()},()=>this.unique());
    return Array.from(indexes.subarray(0,n),i=>names[i]||'');
  }
  xyz() {
    const p=[this.f(),this.f(),-this.f()];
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
function section(data,name) {
  let prev=128;
  const token=[254,128,0,name.length];
  for(const c of name) { const next=c.charCodeAt(0); token.push((next-prev)&255); prev=next; }
  const i=find(data,token);
  check(i>=0,`Missing ${name} marker`);
  return new Stream(data,i+token.length);
}
function networks(s) {
  const lanes = s.array(2,262143);
  let laneCount=0;
  for(const flags of lanes) if(flags) laneCount++;
  s.take(3*laneCount);
  s.skip(1,laneCount,3); s.skip(2,laneCount);
  const ids=s.ids(4,32768,2), n=ids.length;
  s.skip(8,2*n); s.skip(1,n); s.skip(2,2*n);
  const nodes=ids.map(([id,flags])=>{
    const pos=s.xyz(), count=s.b();
    check(count<=8,'Invalid node degree');
    s.take(2*count+4);
    const building=s.h();
    s.take(11);
    return [id,...pos,flags,building];
  });
  const segIds=s.ids(4,36864), m=segIds.length;
  s.skip(4,36863); s.skip(8,2*m); s.skip(4,2*m);
  s.skip(1,m,3); s.skip(2,m); s.skip(1,m,2);
  const segments=segIds.map(([id,flags])=>{
    s.take(14);
    const d=s.xyz(), e=s.xyz(), a=s.h(), b=s.h();
    s.take(10);
    const density=s.b(), seed=s.h();
    s.take(8);
    return [id,a,b,flags,d[0],d[2],e[0],e[2],density,seed];
  });
  const names=s.prefabs(n+m,s.h()+s.h());
  const valid=new Set(nodes.map(a=>a[0]));
  segments.forEach((seg,i)=>{
    check(valid.has(seg[1]) && valid.has(seg[2]),`Bad link ${seg[0]}`);
    seg.push(names[n+i]);
  });
  nodes.forEach((node,i)=>node.push(names[i]));
  check(segments.some(a=>a[10]),'No network prefabs found');
  return {nodes,segments,laneCount};
}
function buildings(s) {
  const ids=s.ids(4,49152), n=ids.length;
  s.skip(4,49151);
  const extra=s.h()+s.h();
  const names=s.prefabs(n,extra);
  s.refs(extra+71);
  s.take(32);
  s.skip(8,2*n); s.skip(2,n,13);
  s.skip(1,n,15); s.skip(1,n*11); s.skip(1,n);
  const w=s.array(1,n), l=s.array(1,n);
  s.skip(1,n,9);
  const levels=s.array(1,n);
  s.skip(4,n,2); s.skip(2,n,2); s.skip(4,n); s.skip(2,n,4);
  s.skip(1,n,5); s.skip(2,n);
  for(let j=0;j<2;j++) for(let k=s.h();k;k--) {s.take(2);s.shared();}
  return ids.map(([id],i)=>{
    s.take(4);
    const p=s.xyz(),angle=s.f();
    s.take(4);
    check(Number.isFinite(angle),`Bad building angle ${id}`);
    return [id,...p, +(angle%(2*Math.PI)).toFixed(4),w[i],l[i],levels[i],names[i]];
  });
}
function trees(s) {
  const n=s.ids(2,262144).length;
  s.prefabs(n);
  const x=s.array(2,n), z=s.array(2,n);
  const result=[];
  for(let i=0;i<n;i++) result.push(x[i]<<16>>16, -(z[i]<<16>>16));
  return result;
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
export function convert(pkg) {
  const data=pkg.entries.find(e=>e.type===52 && e.name.endsWith('_Data'))?.raw;
  const meta=pkg.entries.find(e=>e.type===101)?.raw;
  check(data && meta,'This package has no CS1 city save. Individual assets and maps cannot supply a city network.');
  const version=new Stream(data).u();
  const at=find(meta,new TextEncoder().encode('cityName'));
  const city={format:1,name:at>=0?new Stream(meta,at+8,true).text():pkg.main,source:pkg.name,version,warnings:[]};
  if(version!==121034) city.warnings.push(`Unverified simulation version ${version}`);
  Object.assign(city,networks(section(data,'NetManager')));
  const optional=(key,manager,parse)=>{
    try {city[key]=parse(section(data,manager));}
    catch(err) {city.warnings.push(`${key}: ${err.message}`);city[key]=[];}
  };
  optional('buildings','BuildingManager',buildings);
  optional('transit','TransportManager',transit);
  optional('trees','TreeManager',trees);
  optional('terrain','TerrainManager',s=>Array.from(s.array(2,1081*1081)));
  optional('water','WaterSimulation',s=>Array.from(s.array(2,1081*1081)));
  return city;
}
