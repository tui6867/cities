import {build} from 'esbuild';
import {gzipSync} from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
const file=process.argv[2]||'BigDog.city.json';
const name=path.basename(file,'.city.json').replace(/[^\w-]/g,'_');
const data=gzipSync(fs.readFileSync(file),{level:7}).toString('base64');
const js=await build({entryPoints:['src/main.js'],bundle:true,write:false,minify:true,target:'es2022',legalComments:'inline'});
const license=fs.readFileSync('node_modules/three/LICENSE','utf8');
const html=fs.readFileSync('index.html','utf8')
  .replace('/*__STYLE__*/',()=>fs.readFileSync('src/style.css','utf8'))
  .replace('__CITY__',()=>data)
  .replace('/*__GAME__*/',()=>`/* Three.js\n${license}\n*/\n`+js.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync(`dist/${name}.html`,html);
console.log(`Built dist/${name}.html (${(html.length/1e6).toFixed(1)} MB)`);
