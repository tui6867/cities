// A data-only reader for the subset of .NET binary records used by TM:PE.
// Library and class names are labels. Never load, instantiate or call them.
const utf8 = new TextDecoder('utf-8',{fatal:true});
const MAX_ITEMS = 500000;
function requireData(ok,what) {
  if(!ok) throw new Error(`Invalid TM:PE ${what}`);
}

export function readTrafficRecords(bytes,rootType='TrafficManager.Configuration') {
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const objects=new Map(),schemas=new Map();
  const ref=Symbol('reference'),type=Symbol('type');
  let offset=0,budget=MAX_ITEMS;
  function take(n) {
    const at=offset;
    offset+=n;
    requireData(n>=0 && offset<=bytes.length,'record length');
    return at;
  }
  const byte=()=>data.getUint8(take(1));
  const int=()=>data.getInt32(take(4),true);
  function consume(n) {
    requireData(n>=0 && n<=budget,'item count');
    budget-=n;
  }
  function text() {
    let n=0;
    for(let i=0;i<4;i++){
      const b=byte();
      n+=(b&127)*2**(7*i);
      if(!(b&128)){
        requireData(n<=65536,'string length');
        return utf8.decode(bytes.subarray(take(n),offset));
      }
    }
    throw new Error('Invalid TM:PE string');
  }
  function primitive(tag) {
    switch(tag) {
      case 1: return !!byte();
      case 2: return byte();
      case 6: return data.getFloat64(take(8),true);
      case 7: return data.getInt16(take(2),true);
      case 8: return int();
      case 9: return data.getBigInt64(take(8),true).toString();
      case 10: return data.getInt8(take(1));
      case 11: return data.getFloat32(take(4),true);
      case 14: return data.getUint16(take(2),true);
      case 15: return data.getUint32(take(4),true);
      case 16: return data.getBigUint64(take(8),true).toString();
      default: throw new Error(`Unsupported TM:PE primitive ${tag}`);
    }
  }
  // Only inline primitives need their type at the point of use.
  function memberType(tag) {
    requireData(tag<=7,'member type');
    if(tag===0)return byte();
    if(tag===7)byte();
    if(tag===3 || tag===4)text();
    if(tag===4)int();
    return null;
  }
  function record(depth=0) {
    requireData(depth<64,'record nesting');
    consume(1);
    let tag=byte();
    while(tag===12){int();text();tag=byte();} // BinaryLibrary
    if(tag===9)return {[ref]:int()};
    if(tag===10)return null;
    if(tag===8)return primitive(byte());
    const id=int();
    requireData(!objects.has(id),'duplicate object ID');
    let value;
    if(tag===1 || tag===4 || tag===5) {
      let schema;
      if(tag===1) {
        schema=schemas.get(int());
        requireData(schema,'class reference');
      }else{
        const name=text(),count=int();
        requireData(count>=0 && count<=256,'class size');
        const keys=Array.from({length:count},text);
        const fields=Array.from(bytes.subarray(take(count),offset),memberType);
        if(tag===5)int();
        schema={name,keys,fields};
        schemas.set(id,schema);
      }
      consume(schema.keys.length);
      value=Object.create(null);
      value[type]=schema.name;
      objects.set(id,value);
      schema.keys.forEach((key,i)=>{
        const field=schema.fields[i];
        value[key]=field===null ? record(depth+1) : primitive(field);
      });
    }else if(tag===6){
      value=text();
      objects.set(id,value);
    }else if([7,15,16,17].includes(tag)){
      if(tag===7)requireData(byte()<=1 && int()===1,'array rank');
      const count=int();
      consume(count);
      const element=tag===7?memberType(byte()):tag===15?byte():null;
      value=[];
      objects.set(id,value);
      while(value.length<count) {
        if(element!==null)value.push(primitive(element));
        else if(bytes[offset]===13 || bytes[offset]===14) {
          const run=byte()===13?byte():int();
          requireData(run>0 && run<=count-value.length,'null run');
          for(let n=0;n<run;n++)value.push(null);
        }else value.push(record(depth+1));
      }
    }else throw new Error(`Unsupported TM:PE record ${tag}`);
    return value;
  }
  requireData(byte()===0,'header');
  const root=int();
  int(); // header ID
  requireData(int()===1 && int()===0,'stream version');
  while(bytes[offset]!==11)record();
  requireData(offset+1===bytes.length && objects.get(root)?.[type]===rootType,'root');

  // Resolve forward references with a separate expansion bound. Drop list
  // capacity, dictionary comparers and other runtime-only collection state.
  const resolve=v=>{
    if(v?.[ref]===undefined)return v;
    requireData(objects.has(v[ref]),'object reference');
    return objects.get(v[ref]);
  };
  budget=MAX_ITEMS;
  let textBudget=16*1024*1024;
  function plain(input,depth=0) {
    consume(1);
    requireData(depth<64,'reference cycle or nesting');
    const value=resolve(input);
    if(typeof value==='number')requireData(Number.isFinite(value),'number');
    if(typeof value==='string')requireData((textBudget-=value.length)>=0,'expanded text');
    if(value===null || typeof value!=='object')return value;
    const next=v=>plain(v,depth+1);
    if(Array.isArray(value))return value.map(next);
    const name=value[type];
    if(name.startsWith('System.Collections.Generic.List`')){
      const items=resolve(value._items),n=value._size;
      requireData(Array.isArray(items) && Number.isInteger(n) && n>=0 && n<=items.length,'list size');
      return items.slice(0,n).map(next);
    }
    if(name.startsWith('System.Collections.Generic.Dictionary`'))
      return next(value.KeyValuePairs??[]);
    if(Object.hasOwn(value,'value__'))return next(value.value__);
    const output=Object.create(null);
    for(const key of Object.keys(value)){
      requireData((textBudget-=key.length)>=0,'expanded keys');
      output[key]=next(value[key]);
    }
    return output;
  }
  return plain(objects.get(root));
}
