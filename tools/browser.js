import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250));});
  const url=pathToFileURL('dist/BigDog.html')+'#debug';
  fs.mkdirSync('screens',{recursive:true});
  await page.goto(url);
  await page.waitForFunction(()=>window.inspectCity||!document.querySelector('progress:indeterminate')&&document.querySelector('progress').hidden,null,{timeout:60000});
  console.log(await page.evaluate(()=>[document.getElementById('message').textContent,window.inspectCity?.renderer.web.info.render.calls,window.inspectCity?.renderer.web.info.render.triangles,performance.now()]));
  const press=k=>page.keyboard.press(k);
  const checkFormat=async()=>{
    const counts=await page.evaluate(()=>{
      const {world}=window.inspectCity.g,c=world.city;
      return [c.format,c.lanes.length,world.segmentLanes(21591).length,world.buildingNodes(4361).length,
        c.tmpe.config.LaneConnections.length,c.props.length,c.resources.layers.forest.length,c.warnings.length];
    });
    assert.deepEqual(counts,[2,19152,4,113,33,11216,512*512,0]);
  };
  const shot=async name=>{await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.screenshot({path:`screens/${name}.jpg`,quality:91,timeout:60000});};
  await shot('downtown');
  assert.ok(await page.evaluate(()=>!!window.inspectCity));
  await checkFormat();
  if(!process.argv.includes('--short')){
    const state=()=>page.evaluate(()=>{
      const {g,renderer:r}=window.inspectCity;
      return {look:g.look,pitch:g.pitch,gaze:g.gaze,dragging:!!g.dragging,view:g.view,
        visible:r.car.visible,bus:r.bus.visible,arm:r.rig.arm,roll:r.camera.matrixWorld.elements[1]};
    });
    const drag=async(button,x,y)=>{
      await page.mouse.move(610,325);await page.mouse.down({button});
      await page.mouse.move(x,y,{steps:3});await page.mouse.up({button});
    };
    assert.ok(await page.evaluate(()=>{
      return ['world','hud'].every(id=>{
        const el=document.getElementById(id);
        return ['contextmenu','selectstart','dragstart'].every(type=>
          !el.dispatchEvent(new Event(type,{bubbles:true,cancelable:true})))&&getComputedStyle(el).userSelect==='none';
      });
    }));
    await drag('right',845,312);
    const held=await state();
    assert.ok(Math.abs(held.look)>1&&held.pitch>0&&!held.dragging);
    await shot('orbit');
    assert.equal((await state()).look,held.look);
    await press('v');
    assert.equal((await state()).look,0);
    await page.mouse.move(540,330);await page.mouse.down();await page.mouse.move(575,340);
    assert.equal((await state()).dragging,true);
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await page.mouse.up();assert.equal((await state()).dragging,false);
    await page.mouse.down({button:'right'});
    await page.mouse.move(620,330);
    assert.equal((await state()).dragging,true);
    await press('Escape');
    assert.equal((await state()).dragging,false);
    await page.mouse.up({button:'right'});await press('Escape');
    await press('v');
    await press('c');await shot('first-person');
    assert.equal((await state()).visible,false);
    await press('c');await shot('distant');
    assert.equal((await state()).view,2);
    await press('Escape');await page.getByText('Driving cameras',{exact:false}).first().click();
    const fov=page.getByRole('slider',{name:'Field of view'});
    await fov.focus();await fov.press('ArrowRight');
    assert.equal(await fov.inputValue(),'57');
    await page.getByRole('button',{name:'Chase',exact:true}).click();
    assert.equal(await fov.inputValue(),'59');
    await page.getByRole('button',{name:'Distant chase',exact:true}).click();
    assert.equal(await fov.inputValue(),'57');
    await page.getByRole('button',{name:'Reset this view'}).click();
    await shot('camera-settings');
    await page.getByRole('button',{name:'Chase',exact:true}).click();
    await press('Escape');
    await press('f');await drag('left',695,315);
    const foot=await state();
    for(const k of ['e','q','q','e']){
      await press(k);
      const after=await state();
      assert.ok(Math.abs(Math.sin((after.gaze-foot.gaze)/2))<1e-6);
      assert.equal(after.pitch,foot.pitch);
    }
    await press('r');
    await page.evaluate(()=>{const {g}=window.inspectCity;g.spawn(g.world.starts.Downtown);});
    await press('e');await shot('station');
    await press('e');await shot('ride');
    await page.evaluate(()=>{const {g}=window.inspectCity;g.travel=g.service.route.len*.46;g.trainSpeed=17;});
    await shot('rail');
    await page.evaluate(()=>{const {g}=window.inspectCity;g.travel=g.service.route.len-.01;g.wait=0;});
    await page.waitForFunction(()=>window.inspectCity.g.arrived);
    await press('e');await press('f');
    assert.equal(await page.evaluate(()=>window.inspectCity.g.mode),'walk');
    await press('m');await shot('map');
    await page.getByText('Expressway',{exact:true}).click();
    await shot('highway');
    await press('m');await page.getByText('Tunnel',{exact:true}).click();await shot('tunnel');
    await press('c');await press('c');await shot('tunnel-distant');
    const tunnel=await state();
    assert.ok(tunnel.arm<1&&tunnel.arm>.2&&Math.abs(tunnel.roll)<1e-6,JSON.stringify(tunnel));
    await press('c');
    await page.evaluate(()=>{
      const {g}=window.inspectCity;
      g.spawn(g.world.roads.find(s=>s.id===34293));
      g.traffic.cars=[];
      for(let i=0;i<244;i++)g.drive(1/60,{throttle:1});
      g.car.v=0;
    });
    await shot('bridge');
    const bridge=await state();
    assert.ok(bridge.visible&&Math.abs(bridge.roll)<1e-6);
    await page.evaluate(()=>{
      const {g}=window.inspectCity;
      g.spawn(g.world.roads.find(s=>s.id===28859));
      g.rotateView(-195,20);
    });
    await shot('incline');
    assert.ok(await page.evaluate(()=>{
      const {g,renderer:r}=window.inspectCity;
      const {wheels}=r.car.userData;
      return g.car.tilt>.2&&wheels.every(({hub},i)=>{
        const m=hub.matrixWorld.elements,p=g.car.contacts[i];
        return Math.hypot(m[12]-p.x,m[14]-p.z)<.001&&Math.abs(m[13]-p.y-.357/Math.cos(g.car.tilt))<.001;
      });
    }));
    await press('m');await page.getByText('Downtown',{exact:true}).click();
    await press('m');await page.getByText('Nearest bus',{exact:true}).click();
    await press('b');await page.locator('#panel .row').first().click();
    assert.equal(await page.evaluate(()=>window.inspectCity.g.mode),'bus');
    await shot('bus');
    assert.ok((await state()).bus);
    await page.evaluate(()=>{
      const {g}=window.inspectCity;
      for(let i=0;i<2400&&!g.arrived;i++)g.step(1/60,{fast:true});
    });
    assert.equal(await page.evaluate(()=>window.inspectCity.g.arrived),true);
    await press('b');
    assert.equal(await page.evaluate(()=>window.inspectCity.g.mode),'walk');
    await press('m');await page.getByText('Downtown',{exact:true}).click();
    await press('j');await page.getByText('Parcel delivery',{exact:false}).first().click();
    await page.keyboard.down('d');
    await page.keyboard.down('w');
    await page.waitForFunction(()=>window.inspectCity.g.car.v>1);
    assert.ok(await page.evaluate(()=>{
      const {renderer:r}=window.inspectCity;
      return r.car.userData.wheels.every(({hub,rotor,front})=>Math.abs(rotor.rotation.x)>.001&&
        (front?hub.rotation.y<-.01:hub.rotation.y===0));
    }));
    await page.keyboard.up('d');
    await page.keyboard.up('w');await shot('job');
    assert.ok(await page.evaluate(()=>window.inspectCity.g.job?.kind==='parcel'));
    await press('Escape');await page.getByText('Import a save',{exact:false}).first().click();
    const exported=page.waitForEvent('download',{timeout:60000});
    await page.getByText('Export city data',{exact:false}).first().click();
    const data=await exported;
    assert.ok(fs.readFileSync(await data.path()).equals(fs.readFileSync('BigDog.city.json')),'browser JSON differs from CLI export');
    const saved=page.waitForEvent('download',{timeout:60000});await page.setInputFiles('#file','BigDog.crp');
    const file=await saved;await file.saveAs('screens/converted.html');
    await page.goto(pathToFileURL('screens/converted.html')+'#debug');
    await page.waitForFunction(()=>window.inspectCity,null,{timeout:60000});
    await checkFormat();
    console.log('Re-import',await page.evaluate(()=>window.inspectCity.g.world.city.name));
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
