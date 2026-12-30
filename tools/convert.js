import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {unpack,convert} from '../src/crp.js';

const file=process.argv.slice(2).find(a=>!a.startsWith('--'))||'BigDog.crp';
const base=path.parse(file).name.replace(/[^\w-]/g,'_')||'City';
const pkg=unpack(fs.readFileSync(file));
const dir=path.join('extracted',base);
fs.mkdirSync(dir,{recursive:true});
const entries=pkg.entries.map(({raw,png,...entry},i)=>{
  const prefix=`${i.toString().padStart(3,'0')}-${entry.name.replace(/[^a-z0-9_-]/gi,'_').slice(0,80)}`;
  fs.writeFileSync(path.join(dir,prefix+'.bin'),raw);
  if(png) fs.writeFileSync(path.join(dir,prefix+'.png'),png);
  const checksumMatches=createHash('md5').update(raw).digest('hex')===entry.checksum.toLowerCase();
  if(!checksumMatches)console.warn(`Checksum mismatch: ${prefix}`);
  return {...entry,file:prefix+'.bin',checksumMatches};
});
fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({...pkg,entries},null,2));
console.log(`Extracted ${entries.length} members to ${dir}`);
if (!process.argv.includes('--extract-only')) {
  const city=convert(pkg);
  fs.writeFileSync(base+'.city.json',JSON.stringify(city));
  console.log(`${city.name} v${city.version}, city format ${city.format}: ${city.nodes.length} nodes, ${city.segments.length} segments, ${city.laneCount} lane records`);
  console.log(`${city.buildings.length} buildings, ${city.trees.length/2} trees (${new Set(city.treeTypes).size} types), ${city.props.length} props`);
  const traffic=city.tmpe?.config;
  if(traffic)console.log(`TM:PE: ${traffic.LaneConnections?.length??0} connections, ${traffic.LaneArrows?.length??0} arrows, ${traffic.LaneSpeedLimits?.length??0} speed limits, ${traffic.TimedLights?.length??0} timed signals`);
  if(city.areas)console.log(`Purchased tiles: ${city.areas.purchased.join(', ')}`);
  if(city.resources)console.log(`Resource layers: ${Object.keys(city.resources.layers).join(', ')}`);
  if(city.zoning?.outOfBounds.length)console.warn(`Zoning blocks outside map bounds (preserved): ${city.zoning.outOfBounds.join(', ')}`);
  for(const warning of city.warnings) console.warn(warning);
}
