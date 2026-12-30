import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const port=Number(process.env.PORT||4173);
createServer(async(req,res)=>{
  const name=req.url==='/'?'BigDog.html':req.url.slice(1);
  if(!/^[\w-]+\.html$/.test(name)){res.writeHead(404).end();return;}
  try{
    const body=await readFile('dist/'+name);
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(body);
  }catch{res.writeHead(404).end('Run the build first.');}
}).listen(port,'127.0.0.1',()=>console.log(`http://127.0.0.1:${port}/`));
