import {Ray,Vector3} from 'three';
import {clamp,delta,mix,move} from './world.js';

export const presets=[
  {name:'Chase',distance:7.7,height:3.15,fov:59,smoothing:140},
  {name:'First person',distance:0,height:1.34,fov:73,smoothing:75},
  {name:'Distant chase',distance:12.5,height:6.1,fov:56,smoothing:190}
];
const busViews=[
  {distance:14.6,height:5.7,fov:70,smoothing:170},
  {distance:0,height:2.1,fov:74,smoothing:90}
];
const key='streetlevel.camera.v1';
export function viewSettings(){
  let stored;
  try{stored=JSON.parse(localStorage.getItem(key));}catch{/* File storage may be disabled. */}
  return presets.map((preset,i)=>{
    const view={...preset};
    for(const [field,,min,max] of viewRanges(i)){
      const value=stored?.[i]?.[field];
      if(Number.isFinite(value))view[field]=clamp(value,min,max);
    }
    return view;
  });
}
export function saveViews(views){
  try{localStorage.setItem(key,JSON.stringify(views));}catch{/* Keep session settings. */}
}
export function viewRanges(i){
  return [
    ...(i===1?[]:[['distance','Follow distance',i===0?4:8,i===0?12:20,.1,'m']]),
    ['height','Camera height',i===1?1:1.8,i===1?1.85:9,.05,'m'],
    ['fov','Field of view',45,90,1,'°'],
    ['smoothing','Vertical smoothing',40,350,5,'ms']
  ];
}

// Static collision faces are collected with the same winding and diagonal
// as the rendered quads. Each streamed tile owns and releases its own index.
const cellSize=16;
const cell=x=>Math.floor(x/cellSize);
let castId=0;
export class CameraObstacles {
  constructor(){this.cells=new Map();}
  add(a,b,c,d){
    const minX=cell(Math.min(a.x,b.x,c.x,d.x)),maxX=cell(Math.max(a.x,b.x,c.x,d.x));
    const minZ=cell(Math.min(a.z,b.z,c.z,d.z)),maxZ=cell(Math.max(a.z,b.z,c.z,d.z));
    const face={a,b,c,d,low:Math.min(a.y,b.y,c.y,d.y),high:Math.max(a.y,b.y,c.y,d.y)};
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
      const k=x*65536+z;
      if(!this.cells.has(k))this.cells.set(k,[]);
      this.cells.get(k).push(face);
    }
  }
  clip(probe){
    const {rays,hit,minX,maxX,minZ,maxZ,low,high}=probe;
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
      const list=this.cells.get(x*65536+z);
      if(!list)continue;
      for(const f of list){
        if(f.high<low||f.low>high||f.checked===probe.id)continue;
        f.checked=probe.id;
        for(const ray of rays){
          if(ray.intersectTriangle(f.a,f.b,f.c,false,hit)||ray.intersectTriangle(f.a,f.c,f.d,false,hit))
            probe.clear=Math.min(probe.clear,Math.max(0,ray.origin.distanceTo(hit)-.2));
        }
      }
    }
  }
}

// Cast the centre and four corners of a small camera footprint so that the
// near plane also clears walls when the camera moves nearly parallel to one.
export function clearance(origin,eye,tiles){
  const a=new Vector3().copy(origin),direction=new Vector3().subVectors(eye,a);
  const length=direction.length();
  if(length<.001)return 1;
  direction.normalize();
  const right=new Vector3(direction.z,0,-direction.x).normalize().multiplyScalar(.18);
  const up=new Vector3().crossVectors(direction,right).normalize().multiplyScalar(.13);
  const rays=[new Ray(a,direction)];
  for(const x of [-1,1])for(const y of [-1,1])
    rays.push(new Ray(a.clone().addScaledVector(right,x).addScaledVector(up,y),direction));
  const probe={id:++castId,rays,hit:new Vector3(),clear:length,
    minX:cell(Math.min(a.x,eye.x)-.3),maxX:cell(Math.max(a.x,eye.x)+.3),
    minZ:cell(Math.min(a.z,eye.z)-.3),maxZ:cell(Math.max(a.z,eye.z)+.3),
    low:Math.min(a.y,eye.y)-.3,high:Math.max(a.y,eye.y)+.3};
  for(const tile of tiles)tile.clip(probe);
  return probe.clear/length;
}

export class CameraRig {
  constructor(){this.views=viewSettings();}
  update(game,dt,tiles=[],p=game.p){
    const {mode}=game,bus=mode==='bus',drive=mode==='drive';
    const view=drive?this.views[game.view]:bus?busViews[game.busView]:null;
    const reset=game.cameraReset||this.mode!==mode||this.view!==view;
    this.view=view;this.mode=mode;
    const smooth=(a,b,k)=>reset?b:mix(a,b,1-Math.exp(-dt*k));
    const chase=!!view?.distance;
    this.heading=chase&&!reset?this.heading+delta(this.heading,p.yaw)*(1-Math.exp(-dt*9)):p.yaw;
    const yaw=this.heading+game.look;
    const speed=clamp(Math.abs(p.v||0)/40,0,1);
    let eye,angle=game.pitch;
    if(view){
      const lag=chase?.68:.24;
      this.floor=clamp(smooth(this.floor,p.y,1000/view.smoothing),p.y-lag,p.y+lag);
      // A filtered fraction of the road grade keeps the road in sight. Neither
      // the chassis suspension nor its roll can rotate the horizon.
      this.grade=smooth(this.grade,p.tilt||0,4.2);
      const slope=this.grade*Math.cos(game.look);
      this.distance=smooth(this.distance,view.distance*(1+.24*speed),4);
      const origin={x:p.x,y:p.y+(bus?2.45:1.42),z:p.z};
      if(chase){
        const pivot=bus?2.65:game.view===2?2.13:1.65;
        const rise=view.height-pivot;
        const radius=Math.hypot(this.distance,rise);
        angle+=slope*.48-Math.atan2(rise,this.distance);
        angle=clamp(angle,-1.32,Math.asin(clamp((pivot-.65)/radius,0,1)));
        eye=move({x:p.x,y:this.floor+pivot,z:p.z,yaw},0,-radius*Math.cos(angle),-radius*Math.sin(angle));
      }else{
        angle+=slope*.74;
        const offset=bus?3.9:.18;
        eye=move({x:p.x,y:this.floor,z:p.z,yaw:p.yaw},bus?0:-.31,offset,view.height+offset*Math.tan(this.grade));
      }
      const limit=clearance(origin,eye,tiles);
      // Retract immediately on a hit, then ease back out after clearing it.
      this.arm=Math.min(limit,smooth(this.arm,limit,5));
      const distance=Math.hypot(eye.x-p.x,eye.z-p.z)*this.arm;
      this.hideVehicle=!chase||distance<(bus?6.3:2.55)&&mix(origin.y,eye.y,this.arm)-p.y<(bus?3.7:1.85);
      // In very tight quarters settle inside the cabin, away from the sign
      // or wall that would otherwise fill the frame when the body is hidden.
      const arm=chase&&this.hideVehicle?this.arm*clamp(distance/(bus?6.3:2.55),0,1):this.arm;
      for(const k of ['x','y','z'])eye[k]=mix(origin[k],eye[k],arm);
    }else{
      this.hideVehicle=false;
      eye=move(p,0,0,mode==='ride'?2.3:1.68);
    }
    angle=clamp(angle,-1.45,1.45);
    const target=move({x:eye.x,y:eye.y,z:eye.z,yaw},0,Math.cos(angle),Math.sin(angle));
    const fov=view?view.fov+speed*(chase?7:4):mode==='ride'?67:74;
    this.fov=smooth(this.fov,fov,7);
    game.cameraReset=false;
    return {eye,target,fov:this.fov};
  }
}
