import * as T from 'three';
import {artwork,coupe} from './art.js';
import {Batch,Scenery,vehicles,lining,track} from './city.js';
import {move,sample,delta,mix} from './world.js';

function metroScene(art,service) {
  const {route,next,index}=service;
  const batch=new Batch(art),pts=route.points;
  const start=service.service.stops[index],color=service.service.number===1?0x176fc3:0xd45726;
  for(let j=1;j<pts.length;j++){
    const a=pts[j-1],b=pts[j];
    track(batch,a,b);
    if(a.d<42||b.d>route.len-42)continue;
    batch.strip(a,b,-4,4,-.15,-.15,0x38393d);
    lining(batch,a,b,4,true,true);
    if(j%2===1)for(const s of [-1,1]){
      batch.box(move(a,s*3.89),.22,4.25,.22,0x47474a);
      batch.box(move(a,s*3.67,0,2.68),.065,.14,2.55,0xc0ecff,art.bright);
    }
  }
  for(const [p,st] of [[pts[0],start],[pts.at(-1),next]]){
    batch.box(move(p,0,0,-.42),16,.26,96,0x343b42);
    batch.box(move(p,0,0,6.55),16,.42,96,0x666a70);
    for(const s of [-1,1]){
      batch.box(move(p,s*7.35),.27,6.7,96,0xd4d6d3);
      batch.box(move(p,7.16*s,0,2.98),.14,.72,96,color);
      batch.box(move(p,4.61*s,0,-.3),5.24,1.35,96,0xbcb9ac);
      batch.box(move(p,2.28*s,0,1.055),.45,.028,96,0xfcc54b);
      for(let j=-44;j<45;j+=4){
        batch.box(move(p,4.6*s,j,1.056),5.21,.01,.029,0x717679);
        batch.box(move(p,3.65*s,j,6.35),.35,.15,3.72,0xfff6df,art.bright);
        batch.box(move(p,1.15*s,j,5.71),.24,.12,3.44,0xe0f2ff,art.bright);
      }
      for(let j=-40;j<=40;j+=10){
        batch.box(move(p,5.86*s,j,1),.52,5.6,.6,0x61717d);
        batch.box(move(p,5.86*s,j,2.55),.57,1.13,.65,color);
        batch.box(move(p,0,j,5.94),14.6,.34,.35,0x40505c);
        const sign=move(p,7.03*s,j+4,2.56);sign.yaw+=s*Math.PI/2;
        batch.sign(sign,st.name,4.8,1.38,'#102a41');
        if(j%20===0)batch.sign(move(p,s*3.9,j+5,4.28),`M${service.service.number}   ${next.name}   →`,4.3,.84,'#112134');
      }
    }
    for(let j=-45;j<=45;j++)batch.box(move(p,0,j,-.07),2.6,.094,.25,0x665449);
    for(const s of [-1,1])batch.box(move(p,.73*s,0,.04),.11,.11,95,0xb3b7ba);
    for(const end of [-1,1]){
      const q=move(p,0,47*end);
      for(const s of [-1,1])batch.box(move(q,s*5.6),3.6,6.5,.8,0x37414a);
      batch.box(move(q,0,0,5),8,1.6,.8,0x37414a);
    }
  }
  // Train with separate passengers' view through the end window.
  const train=new Batch(art),p={x:0,y:0,z:0,yaw:0};
  const rect=(x,y,z,w,h,d,c,m)=>train.box(move(p,x,z,y),w,h,d,c,m);
  for(let k=-2;k<=2;k++){
    const z=k*14.8;
    rect(0,.47,z,3.48,1.31,14.37,0xd6d7cb);
    rect(0,1.77,z,3.42,1.67,14.32,0x1b3545);
    rect(0,3.44,z,3.5,.51,14.37,0xd6d7cb);
    rect(0,1.39,z,3.54,.31,14.4,color);
    for(let j=-6;j<=6;j+=2)rect(0,1.51,z+j,3.52,2.1,.19,0xc6caca);
    for(let j of [-4,4])for(let s of [-1,1]){
      rect(1.76*s,1.05,z+j,.12,2.61,1.68,color);
      rect(1.83*s,1.94,z+j,.055,1.18,1.32,0x20333d);
      rect(1.86*s,1.04,z+j,.045,2.72,.06,0x172f46);
    }
  }
  return {building:batch.finish(),train:train.finish()};
}
function cabin(){
  const group=new T.Group();
  function box(x,y,z,w,h,d,color,material){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),material||new T.MeshLambertMaterial({color}));
    m.position.set(x,y,z);group.add(m);
  }
  box(0,-1.33,0,3.4,.17,5,0x363d45);
  box(0,1.28,0,3.45,.22,5,0xddd8c8);
  box(0,1,-1.48,3.41,.46,.23,0xced4d1);
  box(0,-.925,-1.48,3.41,.85,.23,0x415664);
  box(0,-.519,-1.34,3.3,.085,.41,0x1c262e);
  for(const s of [-1,1]){
    box(1.48*s,0,-1.48,.45,2.45,.2,0x9faeaf);
    box(1.254*s,0,-1.485,.09,1.7,.26,0x1c262e);
    box(s*.98,0,-1.16,.043,2.77,.043,0xffc844);
    box(s*1.63,0,0,.17,2.45,3,0x54606c);
  }
  return group;
}
function busBody(art){
  const b=new Batch(art),p={x:0,y:0,z:0,yaw:0};
  const box=(x,y,z,w,h,l,c)=>b.box(move(p,x,z,y),w,h,l,c);
  box(0,.28,0,2.5,1.32,10,0x178062);
  box(0,1.6,0,2.46,1.23,9.97,0x1b3041);
  box(0,2.83,0,2.5,.38,10,0xe5e9df);
  box(0,3.2,-1,1.7,.24,4.4,0xa2afb3);
  box(0,1.36,0,2.53,.26,10.05,0xf1e8d4);
  for(let i=-4;i<=4;i+=2)box(0,1.6,i,2.5,1.24,.085,0x111d23);
  for(const s of [-1,1]){
    box(s*1.06,.56,-5.025,.21,.42,.08,0xff3e22);
    for(const j of [-3,3])box(s*1.13,0,j,.34,.79,.82,0x181d26);
  }
  b.sign(move(p,0,-5.025,2.19),'CITY BUS',1.82,.47,'#0c171e','#ffce66');
  return b.finish();
}
export class Renderer {
  constructor(canvas,world) {
    this.web=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.web.shadowMap.enabled=true;this.web.shadowMap.type=T.PCFShadowMap;
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(62,1,.085,1200);
    this.scene.add(this.camera);
    this.art=artwork();this.scene.environment=this.art.sky;this.scene.environmentIntensity=1.03;
    this.scene.fog=new T.Fog(0xd6e3e9,125,485);
    this.sun=new T.DirectionalLight(0xffe4bf,2.53);
    this.sun.castShadow=true;
    Object.assign(this.sun.shadow.camera,{left:-65,right:65,bottom:-65,top:65,near:2,far:340});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.normalBias=.04;
    this.sun.shadow.bias=-.00017;this.sun.shadow.intensity=.83;
    this.hemi=new T.HemisphereLight(0xe3efff,0xc7b7ae,1.71);
    this.fill=new T.PointLight(0xffecd2,0,36);
    this.scene.add(this.sun,this.sun.target,this.hemi,this.fill);
    this.surface=new T.Group();this.scene.add(this.surface);
    this.car=coupe();this.surface.add(this.car);
    this.bus=busBody(this.art);this.surface.add(this.bus);
    this.drawTraffic=vehicles(this.surface);this.cabin=cabin();this.scene.add(this.cabin);
    this.city=new Scenery(this.surface,world,this.art);
    this.world=world;
    this.resize();
    this.dark=new T.Color(0x11171e);
  }
  resize(){
    this.web.setPixelRatio(Math.min(devicePixelRatio,this.low?1:1.5));
    this.web.setSize(innerWidth,innerHeight,false);
    this.camera.aspect=innerWidth/innerHeight;
    this.camera.updateProjectionMatrix();
  }
  quality(low){
    this.low=low;this.web.shadowMap.enabled=!low;this.resize();
  }
  frame(game,dt) {
    const p=game.p,drive=game.mode==='drive',ride=game.mode==='ride',platform=game.mode==='platform';
    const metro=ride||platform,bus=game.mode==='bus',dark=metro||!!game.road?.seg.tunnel&&(drive||bus);
    this.surface.visible=!metro;
    this.cabin.visible=ride;
    if(this.metro)this.metro.building.visible=this.metro.train.visible=false;
    if(metro) {
      if(this.current!==game.service){
        if(this.metro)for(const o of Object.values(this.metro)){o.removeFromParent();o.children.forEach(m=>m.geometry.dispose());}
        this.metro=metroScene(this.art,game.service);this.current=game.service;
        this.scene.add(this.metro.building,this.metro.train);
      }
      this.metro.building.visible=true;this.metro.train.visible=platform;
      const q=game.service.route.points[0];
      this.metro.train.position.set(q.x,q.y,q.z);this.metro.train.rotation.y=-q.yaw;
      if(ride){
        this.cabin.position.set(p.x,p.y+2.3,p.z);this.cabin.rotation.y=-p.yaw;
      }
    }else{
      this.city.update(p);
      const c=game.car;
      this.car.visible=!bus&&(!drive||game.view!==1);
      this.bus.visible=bus&&game.busView===0;
      if(bus){
        const a=game.bus.edge,dir=a.rev?-1:1;
        this.bus.position.set(p.x,p.y+.03,p.z);
        this.bus.rotation.set(Math.atan2(dir*(a.seg.b.y-a.seg.a.y),a.len),-p.yaw,0,'YXZ');
      }
      this.car.position.set(c.x,c.y+.018,c.z);
      this.car.rotation.set(c.tilt-c.acc*.003,-c.yaw,-c.steer*Math.min(.05,Math.abs(c.v)*.003),'YXZ');
      this.car.userData.tail.color.set(c.acc<-1?0xff6142:0xff1b16);
      this.drawTraffic(game,this.city.lights);
    }
    this.scene.background=dark?this.dark:this.art.sky;
    this.scene.fog.color.set(dark?0x151c26:0xd6e3e9);
    this.scene.fog.near=dark?22:135;this.scene.fog.far=dark?125:460;
    this.hemi.intensity=dark?(platform?2.25:1.02):1.75;
    this.sun.intensity=dark?.05:2.45;
    this.fill.intensity=dark?(metro?88:168):0;
    const light=move(p,0,ride?7:3,3.15);
    this.fill.position.set(light.x,light.y,light.z);
    const focus=move(p,0,18);
    this.sun.target.position.set(focus.x,focus.y,focus.z);
    this.sun.position.set(focus.x+86,focus.y+135,focus.z-44);
    const camera=this.camera;
    let eye,target;
    if(drive){
      if(game.cameraReset||this.yaw===undefined)this.yaw=p.yaw;
      this.yaw+=delta(this.yaw,p.yaw)*(1-Math.exp(-dt*8.5));
      const q={...p,yaw:this.yaw+game.look};
      const distance=game.view===2?12:game.view===1?-1.27:7.65;
      const h=game.view===2?(dark?4.6:6.25):game.view===1?1.34:3.05;
      eye=move(q,0,-distance,h-Math.sin(p.tilt)*distance);
      target=move(q,0,game.view===1?20:6.7,game.view===1?1.14:.63);
      target.y+=Math.sin(p.tilt)*(game.view===1?20:6.7);
      if(!game.dragging)game.look*=Math.exp(-dt*5);
    }else if(bus){
      if(game.cameraReset)this.yaw=p.yaw;
      this.yaw+=delta(this.yaw,p.yaw)*(1-Math.exp(-dt*7));
      const q={...p,yaw:this.yaw+game.look};
      eye=move(q,0,game.busView?3.9:-14.6,game.busView?2.1:dark?4.4:5.7);
      target=move(q,0,12,1.28);
      if(!game.dragging)game.look*=Math.exp(-dt*4);
    }else{
      eye=move(p,0,0,ride?2.3:1.68);
      target=move({...p,yaw:p.yaw+game.look},0,8,eye.y-p.y+game.pitch*8);
      if(ride)target.y+=sample(game.service.route.points,game.travel+8).y-p.y;
    }
    camera.position.set(eye.x,eye.y,eye.z);camera.lookAt(target.x,target.y,target.z);
    const fov=drive?59+Math.min(9,Math.abs(p.v)*.29):ride?67:74;
    camera.fov=mix(camera.fov,fov,1-Math.exp(-dt*7));camera.updateProjectionMatrix();
    game.cameraReset=false;
    this.web.render(this.scene,camera);
  }
}
