import {clamp,delta,dist,mix,move,sample} from './world.js';

// Dimensions in metres, shared with the coupe mesh. Front pair first.
export const TIRE_RADIUS=.357;
const halfTrack=.916,halfBase=1.394;
export const WHEELS=[halfBase,-halfBase].flatMap(forward=>
  [-halfTrack,halfTrack].map(side=>({side,forward})));
const damp=(a,b,k,dt)=>mix(a,b,1-Math.exp(-k*dt));

function assistHeading(road,yaw,speed){
  const {seg,d}=road,forward=Math.cos(road.yaw-yaw)>=0;
  const preview=3+speed*.45;
  const end=forward?seg.b:seg.a,remaining=forward?seg.len-d:d;
  const here=sample(seg.pts,d+(forward?preview:-preview)).yaw+(forward?0:Math.PI);
  // Begin steering before a bend, but leave turns at junctions to the player.
  if(remaining>=preview||end.roads.length!==2)return here;
  const out=end.roads.find(r=>r!==seg);
  if(!out)return here;
  const next=out.a===end?out.pts[0].yaw:out.pts.at(-1).yaw+Math.PI;
  const bend=delta(here,next);
  return Math.abs(bend)<.55?here+bend*(1-remaining/preview):here;
}

export function controls(car,road,input,assist,dt){
  const seg=road.seg,throttle=input.throttle||0,turn=input.turn||0;
  const speed=Math.abs(car.v),dir=Math.sign(car.v);
  const gravel=/gravel/i.test(seg.type);
  const grip=road.gap>seg.width?.53:gravel?.72:1;
  const opposing=dir && throttle*dir<0;
  car.braking=!!(input.brake||opposing);
  if(car.braking){
    // Brake to a stop without integrating through zero. Continued pressure
    // on the opposite pedal selects the other gear after a short pause.
    const force=(input.brake?15.5:10.8)*grip;
    car.v=dir*Math.max(0,speed-dt*force)||0;
    car.acc=car.v===0?0:-dir*force;
    car.shiftDelay=opposing&&!input.brake&&car.v===0?.26:0;
  }else if(car.shiftDelay>0 && throttle===-car.gear){
    car.shiftDelay=Math.max(0,car.shiftDelay-dt);
  }else{
    car.shiftDelay=0;
    if(throttle)car.gear=Math.sign(throttle);
    const power=throttle>0?9.2/(1+.038*speed+.00095*speed*speed):-4.8/(1+.06*speed);
    const target=throttle?power*grip:0;
    if(car.acc*target<0||!throttle)car.acc=0;
    car.acc=damp(car.acc,target,16,dt);
    const drag=(.24+.00145*speed*speed+(throttle?0:.89)+(1-grip)*(.9+speed*.16))*dt;
    const v=clamp(car.v+car.acc*dt,-10,52);
    car.v=Math.sign(v)*Math.max(0,Math.abs(v)-drag);
    if(!throttle&&Math.abs(car.v)<.08)car.v=0;
  }
  car.steer=damp(car.steer,turn,turn?11:19,dt);
  if(!turn&&Math.abs(car.steer)<.001)car.steer=0;
  const steering=.61/(1+speed*.032+speed*speed*.008);
  let yawRate=car.v*Math.tan(steering*car.steer)/(2*halfBase);
  if(assist&&!turn&&car.v>2&&road.gap<seg.width+1){
    const error=delta(car.yaw,assistHeading(road,car.yaw,speed));
    if(Math.abs(error)<.38)yawRate+=clamp(error*2.9,-.6,.6);
  }
  const limit=grip*12.8/Math.max(speed,1);
  yawRate=clamp(yawRate,-limit,limit);
  car.wheelAngle=speed<.5?steering*car.steer:Math.atan(yawRate*2*halfBase/(car.v||1));
  car.lateral=car.v*yawRate;
  return yawRate;
}

export function contactPose(world,car,road,track=halfTrack,base=halfBase){
  const contacts=WHEELS.map(({side,forward})=>{
    const {x,z}=move(car,Math.sign(side)*track,Math.sign(forward)*base);
    return {x,z};
  });
  const [fl,fr,rl,rr]=world.wheelContacts(contacts,road);
  const front=(fl.y+fr.y)/2,rear=(rl.y+rr.y)/2;
  return {
    contacts,y:(front+rear)/2,
    tilt:Math.atan2(front-rear,2*base),
    roll:Math.atan2(fr.y+rr.y-fl.y-rl.y,4*track)
  };
}

// Traffic already has a known segment and travel distance. Fit nearby models
// to the road without moving their simulated positions or changing their paths.
export function trafficPose(world,vehicle,p,near=true,bus=false){
  const {edge:{seg,rev},d}=vehicle;
  if(!near)return {...p,tilt:Math.atan2((rev?-1:1)*(seg.b.y-seg.a.y),seg.len),roll:0};
  const road={x:p.x,y:p.y,z:p.z,seg,d:rev?seg.len-d:d};
  return {...p,...contactPose(world,p,road,bus?1.13:.849,bus?3:1.38)};
}

export function groundCar(world,car,road,dt=0,previous=null){
  Object.assign(car,contactPose(world,car,road));
  if(!previous || !dt){
    car.suspension={lift:0,velocity:0,verticalSpeed:0,pitch:car.tilt,roll:car.roll};
    return;
  }
  const travel=Math.hypot(dist(previous,car),car.y-previous.y)*Math.sign(car.v);
  car.spin=(car.spin-travel/TIRE_RADIUS)%(2*Math.PI);
  // A damped spring absorbs changes in vertical velocity. Only the body
  // floats on the spring; the four hubs remain tied to their contact points.
  const s=car.suspension;
  const verticalSpeed=(car.y-previous.y)/dt;
  s.velocity+=clamp((s.verticalSpeed-verticalSpeed)*.18,-.85,.85);
  s.verticalSpeed=verticalSpeed;
  s.velocity+=(-260*s.lift-23*s.velocity)*dt;
  s.lift=clamp(s.lift+s.velocity*dt,-.048,.048);
  const pitch=car.tilt+clamp(car.acc*.0016,-.023,.016);
  const roll=car.roll+clamp(car.lateral*.0026,-.034,.034);
  s.pitch=clamp(damp(s.pitch,pitch,18,dt),car.tilt-.042,car.tilt+.042);
  s.roll=clamp(damp(s.roll,roll,15,dt),car.roll-.06,car.roll+.06);
}
