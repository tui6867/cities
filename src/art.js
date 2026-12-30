import * as T from 'three';
import {random,mix,clamp} from './world.js';
import {WHEELS,TIRE_RADIUS} from './vehicle.js';

function paint(w,h,draw) {
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const map=new T.CanvasTexture(canvas);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
function grad(g,y,h,...colors) {
  const v=g.createLinearGradient(0,y,0,y+h);
  colors.forEach((c,i)=>v.addColorStop(i/(colors.length-1),c));
  return v;
}
function noise(g,w,h,amp,rng){
  const im=g.getImageData(0,0,w,h),d=im.data;
  for(let i=0;i<d.length;i+=4){
    const t=(rng()+rng()-1)*amp;
    d[i]+=t;d[i+1]+=t;d[i+2]+=t;
  }
  g.putImageData(im,0,0);
}
function sky() {
  const rng=random(772),data=Float32Array.from({length:65536},()=>rng());
  function value(x,y) {
    const u=x%1,v=y%1,i=Math.floor(x)+256*Math.floor(y);
    return mix(mix(data[i&65535],data[(i+1)&65535],u),mix(data[(i+256)&65535],data[(i+257)&65535],u),v);
  }
  const map=paint(2048,1024,(g,w,h)=>{
    g.fillStyle=grad(g,0,520,'#245293','#336da6','#5494ca','#8bc3e4','#ffe8c9');g.fillRect(0,0,w,h);
    const im=g.getImageData(0,0,w,520),d=im.data;
    for(let y=60;y<510;y++)for(let x=0;x<w;x++){
      const j=(x+y*w)*4;
      let v=0;
      for(let i=1;i<=64;i*=2)v+=(value(x*i/110,y*i/32)-.5)/Math.pow(i,.78);
      const opacity=clamp((v+.015)*2.45,0,.87)*clamp((y-60)/185,0,1)*clamp((510-y)/32,0,1);
      for(let k=0;k<3;k++)d[j+k]=mix(d[j+k],254-k*4,opacity);
    }
    g.putImageData(im,0,0);
    g.fillStyle=grad(g,505,86,'#d6e3e9','#899fa7','#505b5c');
    g.fillRect(0,505,w,h-505);
  });
  map.mapping=T.EquirectangularReflectionMapping;
  return map;
}
function facade(style) {
  const rng=random(48+style);
  return paint(768,768,(g,w,h)=>{
    const rect=(x,y,a,b,c)=>{g.fillStyle=c;g.fillRect(x,y,a,b);};
    rect(0,0,w,h,['#d2c7b6','#b38268','#8295a4','#e9e8dd'][style]);
    if(style===1)for(let y=0;y<h;y+=6)for(let x=y%12?-8:0;x<w;x+=16)
      rect(x,y,15,5,`rgba(100,53,32,${rng()*.46})`);
    for(let i=0;i<6;i++)for(let j=0;j<6;j++){
      const x=i*128,y=j*128;
      const glass=style===2;
      const t=glass?3:style===1?23:12,u=glass?4:19;
      const a=x+t,b=y+u,W=128-2*t,H=glass?101:79;
      rect(x,y,128,11,grad(g,y,11,'#171f2b42','#13172000'));
      rect(a-4,b-4,W+8,H+10,'#f5e7d973');
      rect(a-2,b-2,W+4,H+4,'#20272a');
      rect(a+2,b+3,W-4,H-5,grad(g,b,H,glass?'#a5bec8':'#7796ab','#344e63',rng()<.6?'#294153':'#577180'));
      rect(a+3,b+3,W-6,5+rng()*12,'#13191355');
      if(!glass&&rng()<.68){
        const side=rng()>.5?0:W/2;
        rect(a+side+2,b+3,W/2-4,H*.89,`rgba(245,224,195,${.2+rng()*.5})`);
        for(let k=6;k<W/2;k+=5)rect(a+side+k,b+4,2,H*.87,'#21181629');
      }
      if(rng()<.55){
        const cover=3+rng()*H*.62;
        rect(a+2,b+2,W-4,cover,'#e4dfd3a8');
        for(let q=3;q<cover;q+=4)rect(a+2,b+q,W-4,1,'#19222866');
      }
      rect(a+W*.5-1,b,3,H,'#243544');rect(a+1,b+H*.7,W-2,2,'#243544');
      rect(a+W*.5,b,1,H,'#d5dce0');rect(a-4,b+H+2,W+8,4,'#f3efe0');
      rect(a-4,b+H+6,W+8,9,grad(g,b+H+6,9,'#21212c99','#121c2400'));
      if(style===3){
        rect(x,y+83,128,29,'#76899599');rect(x,y+83,128,3,'#1e3442');
        for(let q=0;q<128;q+=12)rect(x+q,y+83,2,29,'#253946');
        rect(x,y+112,128,7,'#faf3e3');rect(x,y+119,128,9,'#46525a');
      }
    }
    noise(g,w,h,12,rng);
  });
}
function tree(){
  const rng=random(813);
  return paint(768,768,(g,w,h)=>{
    const leaves=[];
    function branch(x,y,angle,len,size,level){
      const x2=x+len*Math.sin(angle),y2=y-len*Math.cos(angle);
      g.lineWidth=size;g.strokeStyle=level>3?'#49382a':'#66533e';g.lineCap='round';
      g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();
      if(level===0){leaves.push([x2,y2]);return;}
      const count=level>3?4:3;
      for(let i=0;i<count;i++)branch(x2,y2,angle*.62+(i/(count-1)-.5)*1.85+(rng()-.5)*.38,len*(level===5?.62:.69+rng()*.14),size*.55,level-1);
    }
    branch(w/2,h,0,240,24,5);
    leaves.sort((a,b)=>b[1]-a[1]);
    for(const [x,y] of leaves){
      const light=19+rng()*16+(515-y)*.031;
      for(let j=0;j<100;j++){
        const a=rng()*Math.PI*2,r=rng()*41,u=x+Math.sin(a)*r,v=y+Math.cos(a)*r*.82;
        if(u<9||u>w-9||v<10||v>h-105)continue;
        g.fillStyle=`hsl(${80+rng()*24} 38% ${light+(y-v)*.54+rng()*15-8}%)`;
        g.beginPath();g.ellipse(u,v,3+rng()*5,2+rng()*3,a,0,Math.PI*2);g.fill();
      }
    }
  });
}
export function label(text,background='#155d50',foreground='white',width=512,height=100) {
  const tex=paint(width,height,(g,w,h)=>{
    g.fillStyle=background;g.fillRect(0,0,w,h);
    g.lineWidth=4;g.strokeStyle=foreground;g.strokeRect(6,6,w-12,h-12);
    g.font=`bold ${height*.59}px Arial`;g.fillStyle=foreground;g.textAlign='center';g.textBaseline='middle';
    g.fillText(text,w/2,h*.53,w*.9);
  });
  return new T.MeshBasicMaterial({map:tex,side:T.DoubleSide});
}
export function artwork(){
  const rng=random(151);
  const flat=(options={})=>new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true,...options});
  const surface=(color,grain,asphalt=false)=>paint(512,512,(g,w,h)=>{
    g.fillStyle=color;g.fillRect(0,0,w,h);
    if(asphalt){
      for(let x of [102,410]){
        const gr=g.createLinearGradient(x-90,0,x+90,0);
        gr.addColorStop(0,'#13192100');gr.addColorStop(.5,'#13192140');gr.addColorStop(1,'#13192100');
        g.fillStyle=gr;g.fillRect(x-90,0,180,h);
      }
      for(let i=0;i<65;i++){g.fillStyle='#30302c12';g.fillRect(rng()*w,rng()*h,1+rng()*9,rng()*80);}
    }
    noise(g,w,h,grain,rng);
  });
  // Clear only the foliage between the lens and the vehicle. Treating each
  // leaf billboard as a wall would jolt the chase camera on tree-lined roads.
  const leaves=flat({map:tree(),alphaTest:.52}),subject=new T.Vector3();
  leaves.onBeforeCompile=shader=>{
    shader.uniforms.subject={value:subject};
    shader.fragmentShader='uniform vec3 subject;\n'+shader.fragmentShader.replace(
      '#include <alphatest_fragment>',`
      #include <alphatest_fragment>
      vec3 line = -(viewMatrix * vec4(subject, 1.0)).xyz;
      float t = clamp(dot(vViewPosition, line) / max(dot(line, line), 0.001), 0.0, 1.0);
      float gap = length(vViewPosition - t * line);
      float fade = smoothstep(1.6, 2.5, gap);
      float threshold = fract(dot(floor(gl_FragCoord.xy), vec2(0.75488, 0.56984)));
      if (fade <= threshold) discard;
    `);
  };
  return {sky:sky(),plain:flat(),building:[0,1,2,3].map(i=>flat({map:facade(i)})),
    asphalt:flat({map:surface('#5b5d60',48,true)}),grass:flat({map:surface('#91a667',54)}),
    tile:flat({map:surface('#c4c1b8',28)}),tree:leaves,subject,
    bright:new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),
    labels:new Map()};
}

// Original coupe body loft. Profiles run from nose to rear deck in local +Z.
export function coupe() {
  const group=new T.Group();
  const body=new T.Group();group.add(body);
  const finish=(color,metalness=.1,roughness=.4)=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide});
  const paintwork=finish('#ff571b',.55,.23),glass=finish('#162732',.64,.12),trim=finish('#14181d',.34,.31),silver=finish('#ced3cf',.83,.2);
  const tail=new T.MeshBasicMaterial({color:0xff2923});
  const add=(geo,m,x=0,y=0,z=0,parent=body)=>{
    const obj=new T.Mesh(geo,m);obj.position.set(x,y,z);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;
  };
  const box=(x,y,z,w,h,d,mat)=>add(new T.BoxGeometry(w,h,d),mat,x,y,z);
  function loft(rows,mat) {
    const verts=[],idx=[];
    for(let j=0;j<rows.length;j++){
      const [z,w,low,high,k=.88]=rows[j];
      const ring=[[-w*.89,low],[-w,low+.09],[-w,high-.12],[-w*k,high-.035],[-w*k*.83,high],[w*k*.83,high],[w*k,high-.035],[w,high-.12],[w,low+.09],[w*.89,low]];
      for(const [x,y]of ring)verts.push(x,y,z);
      if(j)for(let i=0;i<10;i++){
        const a=(j-1)*10+i,b=(j-1)*10+(i+1)%10;
        idx.push(a,a+10,b,b,a+10,b+10);
      }
    }
    const last=(rows.length-1)*10;
    for(let i=1;i<9;i++)idx.push(0,i,i+1,last,last+i+1,last+i);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setIndex(idx);geo.computeVertexNormals();
    return add(geo,mat);
  }
  loft([[-2.28,.79,.19,.63],[-2.12,.934,.15,.75],[-1.52,.985,.14,.87],[-.83,.94,.14,.91],[.6,.954,.14,.89],[1.34,1.005,.14,.97],[2.05,.98,.17,.95],[2.22,.905,.24,.9]],paintwork);
  loft([[-1.12,.855,.72,.88],[-.48,.821,.74,1.285],[-.24,.817,.75,1.35],[.63,.835,.77,1.36],[1.52,.89,.81,.97]],glass);
  loft([[-.45,.71,1.23,1.32],[-.19,.723,1.24,1.395],[.55,.74,1.25,1.397],[.78,.744,1.21,1.33]],paintwork);
  box(0,.7,2.22,1.75,.24,.06,trim);
  box(0,.735,2.256,1.68,.036,.015,tail);
  box(0,.316,2.206,1.76,.245,.13,trim);
  box(0,.505,2.264,.47,.139,.021,label('SL  ·  026','#eae8db','#14202c',320,90));
  box(0,.96,2.062,1.79,.055,.2,trim);
  box(0,.949,2.163,1.53,.023,.018,tail);
  box(0,.309,2.284,1.085,.123,.02,trim);
  for(let j=-3;j<=3;j++)box(j*.133,.214,2.242,.031,.155,.21,trim);
  box(0,.605,2.267,.116,.045,.016,silver);
  box(0,.37,-2.265,1.31,.29,.08,trim);
  for(const side of [-1,1]){
    box(side*.664,.672,2.26,.36,.047,.017,tail);
    box(side*.646,.611,-2.265,.42,.076,.035,new T.MeshBasicMaterial({color:0xfff9d8}));
    box(side*.858,1.095,.16,.036,.45,.092,trim);
    const post=box(side*.744,1.141,1.095,.099,.079,.96,paintwork);post.rotation.x=.402;
    box(side*.998,.98,-.658,.245,.13,.211,trim);
    box(side*.973,.18,0,.07,.11,2.16,trim);
    for(const x of [.64,.799]){
      const pipe=add(new T.CylinderGeometry(.075,.075,.13,18),silver,x*side,.293,2.26);
      pipe.rotation.x=Math.PI/2;
      add(new T.CircleGeometry(.057,18),trim,x*side,.293,2.328);
    }
  }
  const tire=new T.CylinderGeometry(TIRE_RADIUS,TIRE_RADIUS,.255,36);
  const rim=new T.TorusGeometry(.241,.025,8,32),spoke=new T.BoxGeometry(.031,.476,.033);
  const rubber=finish('#111316',.02,.84);
  const wheels=WHEELS.map(({side,forward})=>{
    const hub=new T.Group(),rotor=new T.Group();
    group.add(hub);hub.add(rotor);hub.position.set(side,TIRE_RADIUS,-forward);
    const outside=Math.sign(side)*.136;
    add(tire,rubber,0,0,0,rotor).rotation.z=Math.PI/2;
    add(rim,silver,outside,0,0,rotor).rotation.y=Math.PI/2;
    for(let i=0;i<5;i++)add(spoke,silver,outside,0,0,rotor).rotation.x=i*Math.PI/5;
    return {hub,rotor,front:forward>0};
  });
  const blob=paint(128,128,(g,w,h)=>{
    const grad=g.createRadialGradient(64,64,10,64,64,64);
    grad.addColorStop(0,'#000d');grad.addColorStop(.65,'#0009');grad.addColorStop(1,'#0000');
    g.fillStyle=grad;g.fillRect(0,0,w,h);
  });
  const shadow=add(new T.PlaneGeometry(3.5,6.75),new T.MeshBasicMaterial({map:blob,transparent:true,depthWrite:false}),0,.055,0,group);
  shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;
  group.userData={tail,body,shadow,wheels};
  return group;
}

export function poseCoupe(model,car){
  const {body,shadow,wheels,tail}=model.userData,s=car.suspension;
  model.position.set(car.x,car.y,car.z);
  model.rotation.y=-car.yaw;
  body.position.y=.018+s.lift;
  body.rotation.set(s.pitch,0,s.roll,'YXZ');
  shadow.rotation.set(car.tilt-Math.PI/2,0,car.roll,'ZXY');
  tail.color.set(car.braking?0xff6142:0xff1b16);
  wheels.forEach(({hub,rotor,front},i)=>{
    hub.position.y=car.contacts[i].y-car.y+TIRE_RADIUS/Math.cos(car.tilt);
    hub.rotation.y=front?-car.wheelAngle:0;
    rotor.rotation.x=car.spin;
  });
}
