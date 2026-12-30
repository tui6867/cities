import * as T from 'three';
import {dist,move,sample,random,footprint,stripCorners,vergeWidth} from './world.js';
import {CameraObstacles} from './camera.js';
import {trafficPose} from './vehicle.js';
import {label} from './art.js';
import {signal} from './sim.js';

const colors=new Map();
const rgb=c=>{
  if(!colors.has(c))colors.set(c,new T.Color(c));
  return colors.get(c);
};
// A quad batch shares a single material per city tile.
export class Batch {
  constructor(art) { this.art=art;this.parts=new Map();this.lights=[]; }
  quad(mat,a,b,c,d,col=0xffffff,w=1,h=1,u=0,v=0) {
    if(this.solid)this.obstacles?.add(a,b,c,d);
    let data=this.parts.get(mat);
    if(!data)this.parts.set(mat,data={p:[],uv:[],colors:[],idx:[]});
    const i=data.p.length/3, color=rgb(col);
    for (const p of [a,b,c,d]){
      data.p.push(p.x,p.y,p.z);data.colors.push(color.r,color.g,color.b);
    }
    data.uv.push(u,v,u+w,v,u+w,v+h,u,v+h);
    data.idx.push(i,i+1,i+2,i,i+2,i+3);
  }
  box(p,w,h,d,c,mat=this.art.plain,tw=1,th=1){
    const a=move(p,-w/2,-d/2),b=move(p,w/2,-d/2),e=move(p,w/2,d/2),f=move(p,-w/2,d/2);
    const up=x=>({...x,y:x.y+h}),A=up(a),B=up(b),E=up(e),F=up(f);
    this.quad(mat,a,b,B,A,c,tw,th);this.quad(mat,b,e,E,B,c,tw,th);
    this.quad(mat,e,f,F,E,c,tw,th);this.quad(mat,f,a,A,F,c,tw,th);
    this.quad(this.art.plain,A,B,E,F,c);
    this.quad(this.art.plain,f,e,b,a,c);
  }
  strip(a,b,x1,x2,y1,y2,col,mat=this.art.plain){
    this.quad(mat,...stripCorners(a,b,x1,x2,y1,y2),col,
      Math.max(1,Math.round(Math.abs(x2-x1)/3.55)),dist(a,b)/7,0,(a.d||0)/7);
  }
  sign(p,text,w,h,bg,fg='white'){
    const key=text+bg;
    if(!this.art.labels.has(key))this.art.labels.set(key,label(text,bg,fg,Math.round(110*w/h),110));
    this.quad(this.art.labels.get(key),move(p,-w/2),move(p,w/2),move(p,w/2,0,h),move(p,-w/2,0,h));
  }
  finish() {
    const group=new T.Group();group.userData.lights=this.lights;group.userData.obstacles=this.obstacles;
    for(const [material,{p,uv,colors,idx}] of this.parts){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.setIndex(idx);geo.computeVertexNormals();geo.computeBoundingSphere();
      const m=new T.Mesh(geo,material);
      m.castShadow=material!==this.art.grass&&material!==this.art.asphalt&&material!==this.art.bright;
      m.receiveShadow=true;group.add(m);
    }
    return group;
  }
}
function tree(batch,p,size,seed){
  const tint=[0xa7ba77,0xcedba6,0x96b493,0xb6c293,0xffd388,0xdbe3bf][seed%6];
  for(let j=0;j<3;j++){
    const q={...p,yaw:seed+j*Math.PI/3},w=size*.43;
    batch.quad(batch.art.tree,move(q,-w),move(q,w),move(q,w,0,size),move(q,-w,0,size),tint);
  }
}
function building(batch,record) {
  const [id,,,,,,,level,type]=record,p=footprint(record);
  if(!p)return;
  const rng=random(id*217),{W,D,house}=p;
  const high=/^H\d|office|tenement/i.test(type),office=/office/i.test(type);
  const floors=house?2:high?Math.floor(3+level*2.2+rng()*5):Math.floor(2+rng()*3);
  const H=3.35*floors;
  const style=office?2:house?1:[0,1,2,3,3,0][id%6];
  const tone=[0xf1e9dc,0xbcc7ca,0xfff9ec,0xd5d6cf,0xffeadb][id%5];
  const bx=(a,b,c,u,v,q,col)=>batch.box(move(p,a,b,c),u,v,q,col);
  batch.solid=true;
  bx(0,0,-4,W+1,4.3,D+1,0x898982);
  batch.box(move(p,0,0,.25),W,H,D,tone,batch.art.building[style],Math.max(2,Math.round(W/3.25))/6,floors/6);
  bx(0,0,H+.25,W+.38,.38,D+.38,0x66696c);
  bx(W*.18,0,H+.61,W*.33,1.25,D*.38,0xa8a59d);
  batch.solid=false;
  if(!house){
    for(let j=0;j<3;j++) bx(-W*.29,2*j-2,H+.62,1.58,.83,1.72,0xb4b6b8);
    for(const side of [-1,1]){
      batch.solid=true;
      bx(0,side*D*.5,.2,W*.98,3.2,.42,0x263c49);
      bx(0,side*(D*.5+.42),3.25,W+1,.35,1.45,[0xa44e36,0x303c41,0xdabe8a,0x32625c][id%4]);
      batch.solid=false;
      bx(0,side*(D*.5+.24),.3,1.64,2.72,.06,0x506575);
      bx(0,side*(D*.5+.3),.3,.054,2.72,.04,0xc1c7c8);
      if(id%3!==0){
        const q=move(p,0,side*(D*.5+1.17),2.84);if(side===1)q.yaw+=Math.PI;
        batch.sign(q,['MARKET','BOOKS','CAFE','DINER','STUDIO','PHARMACY','BAKERY','COFFEE'][id%8],Math.min(W*.76,5.4),.91,
          ['#963f26','#153644','#6e614e','#174943'][id%4]);
      }
      for(let j=0;j<=W;j+=3.65)bx(j-W/2,side*(D*.5+.22),.12,.19,3.1,.22,0xb9b7ac);
      if(style===3||style===0){
        for(let j=1;j<floors;j+=2)bx(0,side*(D*.5+.12),j*3.35,W,.18,.6,0xe2d9ca);
      }
    }
  }
}
function lamp(batch,p,s){
  batch.box(p,.118,7.35,.12,0x485058);
  batch.box(move(p,-s*1,0,7.28),2.15,.107,.14,0x515358);
  batch.box(move(p,-s*2,0,7.18),1,.17,.4,0x39444a);
  batch.box(move(p,-s*2,0,7.16),.85,.04,.36,0xfff4ce,batch.art.bright);
}
export function lining(batch,a,b,w,roof=true,rail=false){
  const h=rail?5.1:6;
  for(const s of [-1,1]){
    const x=s*w;
    batch.strip(a,b,x,x,-.5,h-1,0x767779);
    batch.strip(a,b,x,x-s, h-1,h,0x565d61);
    batch.strip(a,b,x-s*.02,x-s*.02,.28,.88,0x353c43);
    batch.strip(a,b,x-s*.03,x-s*.03,1.6,1.77,0xce8e37);
    if(roof&&Math.floor(a.d/5)%3!==1)
      batch.strip(a,b,x-s*1.55,x-s*1.28,h-.08,h-.08,0xfff6df,batch.art.bright);
  }
  if(roof)batch.strip(a,b,-w+1,w-1,h,h,0x393f46);
}
function road(batch,r,world) {
  const {pts,width:w,tunnel,highway,elevated,slope}=r;
  const verge=vergeWidth(r);
  const from=r.a.radius,to=r.len-r.b.radius;
  const gravel=r.type.includes('Gravel');
  for(let j=1;j<pts.length;j++){
    const a=pts[j-1],b=pts[j],d=(a.d+b.d)*.5;
    const strip=(l,u,y,c,mat)=>batch.strip(a,b,l,u,y,y,c,mat);
    batch.solid=true;
    strip(-w,w,0,gravel?0xdfc592:0xffffff,gravel?batch.art.tile:batch.art.asphalt);
    if(tunnel||slope)lining(batch,a,b,w+verge,tunnel);
    if(elevated||highway||tunnel){
      strip(-w-verge,w+verge,-.24,0x68686a);
      for(const s of [-1,1])batch.strip(a,b,s*w,s*w,-.65,.01,0x84868c);
    }
    batch.solid=false;
    if(d<from||d>to)continue;
    if(!gravel){
      const step=3.55,count=r.lanes*(r.one?1:2);
      for(let k=1;k<count;k++){
        const x=(k-count/2)*step;
        if(!r.one&&x===0){
          strip(-.19,-.065,.033,0xffce65);
          strip(.065,.19,.033,0xffce65);
        }else if(j%3===1)strip(x-.075,x+.075,.034,0xf8f3e3);
      }
    }
    for(const s of [-1,1]){
      if(!gravel)strip(s*(w-.59),s*(w-.44),.032,highway&&s===(r.flags&16?1:-1)?0xffce68:0xfefcf4);
      batch.solid=true;
      if(!highway&&!tunnel&&!slope){
        strip(s*w,s*(w+verge),.15,0xe1e0dd,batch.art.tile);
        batch.strip(a,b,s*w,s*w,-.6,.15,0xbcb9af);
        strip(s*w,s*(w+.22),.165,0xe4e1d6);
        batch.strip(a,b,s*(w+verge),s*(w+verge),-1.45,.15,0x928d84);
      }
      if((highway||elevated)&&!tunnel&&!slope){
        const x=s*(w-.07);
        batch.strip(a,b,x,x,.37,.71,0xa7adb1);
        strip(x-.12,x+.12,.715,0xe1dcd2);
        batch.box(move(a,x),.12,.68,.14,0x7b7d7d);
      }
      batch.solid=false;
    }
  }
  if(elevated)for(let d=14;d<r.len;d+=30){
    const p=sample(pts,d);
    const height=p.y-world.ground(p)+2.6;
    // Leave clear space above roads passing under this deck.
    const under=world.grid.near(p,w*.52+12).some(({a,seg})=>
      seg!==r&&!seg.tunnel&&a.y<p.y-3&&dist(a,p)<seg.width+w*.4+2);
    if(height<3||under)continue;
    batch.solid=true;
    batch.box(move(p,0,0,-height),Math.min(w*.61,3.2),height-.25,2.3,0x999892);
    batch.box(move(p,0,0,-1.19),w*1.65,.95,2.86,0x878890);
    batch.solid=false;
  }
  if(!tunnel&&!slope){
    for(let d=from+8;d<to-3;d+=16){
      const p=sample(pts,d);
      for(const s of [-1,1]){
        if(!elevated&&!highway&&/tree/i.test(r.type)){
          const q=move(p,s*(w+1.72),0,.15);
          batch.box(q,1.55,.09,2.65,0x525345);
          tree(batch,q,8+(r.id+Math.round(d))%5,r.id+Math.round(d+s));
        }
        if(!gravel&&((d-from-8)%48===0)&&(!highway||s===1))lamp(batch,move(p,s*(w+.55)),s);
      }
    }
  }
  for(const n of [r.a,r.b]){
    if(!n.junction||highway||tunnel||n.radius*2>=r.len)continue;
    const end=n===r.b?1:-1, p=sample(pts,n===r.a?n.radius+1:r.len-n.radius-1);
    if(end===-1)p.yaw+=Math.PI;
    for(let x=-w+.65;x<w-.5;x+=1.02)batch.box(move(p,x,0,.065),.52,.012,2.15,0xeee9db);
    if(n.signal){
      const post=move(p,w+.33);
      batch.box(post,.145,5.54,.145,0x384045);
      batch.box(move(post,-2.3,0,5.45),4.8,.135,.14,0x3a4142);
      const light=move(post,-4.4,0,4.02);
      batch.box(light,.56,1.48,.45,0x242e33);
      batch.lights.push({p:move(light,0,-.241),n});
    }
  }
  if(highway&&!tunnel&&!r.ramp&&r.len>36&&r.edges[0].to.junction){
    const p=sample(pts,r.len*.5);if(r.flags&16)p.yaw+=Math.PI;
    for(const side of [-1,1])batch.box(move(p,side*(w+.3)),.22,7.6,.28,0x666e76);
    batch.box(move(p,0,0,7.36),w*2+1,.3,.3,0x777e82);
    const e=r.edges[0];
    const diverge=e.to.out.find(o=>o.seg.ramp);
    const left=diverge&&Math.sin(diverge.start-e.end)<0;
    const sign=diverge?(left?'↖  EXIT      EXPRESS  ↑':'↑  EXPRESS     EXIT  ↗'):'↑    EXPRESSWAY    ↑';
    batch.box(move(p,0,0,5.38),8.45,1.98,.28,0x626f72);
    batch.sign(move(p,0,-.22,5.45),sign,8.4,1.86,'#126450');
  }
}
export function track(batch,a,b){
  batch.strip(a,b,-2.25,2.25,-.12,-.12,0x353736);
  for(const s of [-1,1])batch.strip(a,b,.68*s,.79*s,.08,.08,0xc6ccd0);
  for(let d=0;d<dist(a,b);d+=.96)batch.box(move(a,0,d,-.08),2.55,.102,.23,0x665348);
}
function station(batch,st){
  const p=st.entry;
  batch.box(move(p,0,0,-1),10,1.3,8,0x999793);
  batch.box(move(p,0,-2),9,3.75,3,0x183040);
  for(let j=0;j<10;j++)batch.box(move(p,0,3.8-j*.42,.15-j*.15),5,.15,.43,0x9c9a93);
  for(const s of [-1,1]){
    batch.box(move(p,s*3.9),.32,4.4,7,0x345765);
    batch.box(move(p,s*2.72,2),.16,1.2,4.3,0xd0d8d7);
  }
  batch.box(move(p,0,0,4.3),9.8,.34,8.6,0x243546);
  const face={...p,yaw:p.yaw+Math.PI};
  batch.sign(move(face,0,-4.32,3.1),`M   ${st.name}`,8,1.46,'#115fba');
  batch.box(move(face,4.62,-4),.18,6,.18,0x303b43);
  batch.sign(move(face,4.62,-4.21,4.9),'M',1.67,1.67,'#115fba');
}
function busStop(b,stop){
  const e=stop.e;
  const p=sample(e.seg.pts,e.rev?e.len-stop.d:stop.d);
  if(e.rev)p.yaw+=Math.PI;
  const q=move(p,e.seg.width+1.05);
  b.box(q,.12,3.5,.12,0x354453);
  b.sign(move(q,0,-.1,2.66),'BUS',1.39,.83,'#117957');
  b.box(move(q,1.2,-2.7,.17),.61,.49,3,0x42576a);
}
const SIZE=224;
export class Scenery {
  constructor(scene,world,art){
    this.scene=scene;this.art=art;this.world=world;
    this.cache=new Map();this.tiles=new Map();
    const add=(p,kind,v)=>{
      const k=Math.floor(p.x/SIZE)*65536+Math.floor(p.z/SIZE);
      if(!this.tiles.has(k))this.tiles.set(k,{roads:[],tracks:[],buildings:[],trees:[],stations:[],stops:[]});
      this.tiles.get(k)[kind].push(v);
    };
    for(const r of world.roads)add(r.mid,'roads',r);
    for(const r of world.tracks)add(r.mid,'tracks',r);
    for(const b of world.city.buildings)add({x:b[1],z:b[3]},'buildings',b);
    for(const s of world.stations)add(s.entry,'stations',s);
    const placed=new Set();
    for(const s of world.busStops){
      const k=`${Math.round(s.p.x)},${Math.round(s.p.z)}`;
      if(!placed.has(k))add(s.p,'stops',s);
      placed.add(k);
    }
    const trees=world.city.trees;
    for(let i=0;i<trees.length;i+=2){
      const p={x:trees[i]*.263671875,z:trees[i+1]*.263671875};
      add(p,'trees',p);
    }
  }
  tile(x,z,key){
    const b=new Batch(this.art),w=this.world,tile=this.tiles.get(key);
    b.obstacles=new CameraObstacles();
    b.solid=true;
    const grid=[];
    const step=8, n=SIZE/step;
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const p={x:x*SIZE+j*step,z:z*SIZE+i*step};
      const ground=w.ground(p),water=w.height(p,w.city.water);
      p.y=ground-.45;p.water=water;p.level=ground+water;
      const r=w.nearest(p,21);
      if(r&&!r.seg.tunnel&&!r.seg.elevated&&r.gap<r.seg.width+10){
        p.y=Math.min(p.y,r.y-.64);
        if(!r.seg.slope&&r.gap<r.seg.width+7&&ground>r.y-5)p.y=r.y-.64;
      }
      grid.push(p);
      if(!i||!j)continue;
      const k=grid.length-1,a=grid[k-n-2],c=grid[k-n-1],d=grid[k-1];
      b.quad(this.art.grass,d,p,c,a,0xffffff,1,1);
      if(Math.max(p.water,c.water,d.water,a.water)>.38){
        const up=q=>({...q,y:q.water>.1?q.level-.16:q.y-.45});
        b.quad(this.art.plain,up(d),up(p),up(c),up(a),0x43869b);
      }
    }
    b.solid=false;
    if(tile){
      for(const r of tile.roads)road(b,r,w);
      for(const r of tile.tracks)if(!r.tunnel){
        for(let i=1;i<r.pts.length;i++)track(b,r.pts[i-1],r.pts[i]);
      }
      for(const rec of tile.buildings)building(b,rec);
      b.solid=true;
      for(const st of tile.stations)station(b,st);
      for(const s of tile.stops)busStop(b,s);
      b.solid=false;
      for(const p of tile.trees){
        const seed=Math.abs(Math.floor(p.x*91+p.z*67));
        if(seed%3===0)continue;
        const r=w.nearest(p,15);
        if(r&&r.gap<r.seg.width+3&&!r.seg.tunnel)continue;
        p.y=w.ground(p)-.8;
        tree(b,p,7+seed%11,seed);
      }
    }
    const group=b.finish();this.scene.add(group);return group;
  }
  update(p){
    const x=Math.floor(p.x/SIZE),z=Math.floor(p.z/SIZE);
    if(this.x===x&&this.z===z)return;
    this.x=x;this.z=z;
    const keep=new Set();
    for(let i=x-2;i<=x+2;i++)for(let j=z-2;j<=z+2;j++){
      const k=i*65536+j;keep.add(k);
      if(!this.cache.has(k))this.cache.set(k,this.tile(i,j,k));
    }
    for(const [key,o] of this.cache)if(!keep.has(key)){
      o.removeFromParent();for(const m of o.children)m.geometry.dispose();this.cache.delete(key);
    }
    this.lights=[...this.cache.values()].flatMap(g=>g.userData.lights);
    this.obstacles=[...this.cache.values()].map(g=>g.userData.obstacles);
  }
}
export function vehicles(scene) {
  const geom=new T.BoxGeometry(),dummy=new T.Object3D(),root=new T.Object3D();
  const mesh=new T.InstancedMesh(geom,new T.MeshLambertMaterial(),2700);
  mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);
  const palette=[0xedd9c1,0xe5e7e8,0x5b6772,0x25486c,0x8a2821,0x182c32,0x9babb5,0xe9b03a,0x293340,0xfaf7ea];
  return (game,lights)=>{
    let i=0;
    function place(p){
      root.position.set(p.x,p.y,p.z);
      root.rotation.set(p.tilt||0,-p.yaw,p.roll||0,'YXZ');
      root.updateMatrix();
    }
    function put(x,y,z,w,h,l,color){
      if(i>=2700)return;
      dummy.position.set(x,y,-z);dummy.scale.set(w,h,l);dummy.updateMatrix();
      dummy.matrix.premultiply(root.matrix);
      mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i++,rgb(color));
    }
    for(const c of game.traffic.cars){
      const range=dist(game.p,c.p),col=palette[c.color],v=c.color%4===1;
      if(range>370)continue;
      place(trafficPose(game.world,c,c.p,range<105));
      put(0,.579,0,1.84,.715,4.34,col);
      put(0,.035,0,1.84,.034,4.28,0x282a2c);
      put(0,1.101,-.21,1.67,v?.71:.5,v?3.24:2.55,0x1d3442);
      put(0,v?1.46:1.38,-.21,1.71,.115,v?3.18:2.42,col);
      put(0,.37,-2.178,1.73,.14,.055,0x222629);
      put(0,.57,-2.186,.41,.124,.04,0xeae8da);
      for(const s of [-1,1]){
        put(.83*s,1.127,-.14,.08,v?.71:.5,.14,col);
        put(.966*s,.984,.82,.23,.135,.23,col);
        put(.656*s,.747,-2.193,.46,.142,.075,c.acc<-1?0xff3210:0x9e1512);
        put(.656*s,.748,2.158,.405,.16,.1,0xffffe9);
        for(const j of [-1,1])put(s*.849,.32,1.38*j,.205,.634,.663,0x171b20);
      }
    }
    for(const {p,n} of lights||[]){
      if(dist(p,game.p)>190)continue;
      place(p);
      const phase=signal(n,p.yaw,game.time);
      for(let k=0;k<3;k++)put(0,.31+k*.43,-.045,.29,.294,.12,
        ['green','amber','red'][k]===phase?[0x28ff8b,0xffb000,0xff2815][k]:0x11191c);
    }
    mesh.count=i;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  };
}
