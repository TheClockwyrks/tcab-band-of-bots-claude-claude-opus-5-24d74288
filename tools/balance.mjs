import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/b/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8125,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage();
p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:8125/b/",{waitUntil:"networkidle"});
await p.waitForTimeout(1000);
const diff = process.argv[2]?+process.argv[2]:1;
const out=[];
for(let s=1;s<=16;s++){ out.push(await p.evaluate(([d,sd])=>window.__simPlayer(600,d,sd),[diff,s*13])); }
console.table(out);
const wins=out.filter(o=>o.won).length;
console.log("wins",wins+"/"+out.length,"avg place",(out.reduce((a,o)=>a+o.place,0)/out.length).toFixed(1),"avg kills",(out.reduce((a,o)=>a+o.kills,0)/out.length).toFixed(1),"avg t",(out.reduce((a,o)=>a+o.t,0)/out.length).toFixed(0));
await b.close();server.close();
