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
    await press('m');await page.getByText('Downtown',{exact:true}).click();
    await press('m');await page.getByText('Nearest bus',{exact:true}).click();
    await press('b');await page.locator('#panel .row').first().click();
    assert.equal(await page.evaluate(()=>window.inspectCity.g.mode),'bus');
    await shot('bus');
    await page.evaluate(()=>{
      const {g}=window.inspectCity;
      for(let i=0;i<2400&&!g.arrived;i++)g.step(1/60,{fast:true});
    });
    assert.equal(await page.evaluate(()=>window.inspectCity.g.arrived),true);
    await press('b');
    assert.equal(await page.evaluate(()=>window.inspectCity.g.mode),'walk');
    await press('m');await page.getByText('Downtown',{exact:true}).click();
    await press('j');await page.getByText('Parcel delivery',{exact:false}).first().click();
    await page.keyboard.down('w');
    await page.waitForFunction(()=>window.inspectCity.g.car.v>1);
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
