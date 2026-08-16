import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/s/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8139,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage({viewport:{width:1366,height:768}});
const errs=[];p.on("pageerror",e=>errs.push("PAGE "+e.message));p.on("console",m=>{if(m.type()==="error")errs.push(m.text())});
await p.goto("http://localhost:8139/s/",{waitUntil:"networkidle"});
await p.waitForTimeout(1500);
const keys=["KeyW","KeyA","KeyS","KeyD","KeyQ","KeyE","Digit1","Digit2","Digit3","ShiftLeft","Space","Tab","KeyF","KeyM"];
const t0=Date.now();
let frames=0;
while (Date.now()-t0 < 150000) {
  const k = keys[Math.floor(Math.random()*keys.length)];
  await p.keyboard.down(k);
  await p.mouse.move(Math.random()*1366, Math.random()*768);
  if (Math.random()<0.5) await p.mouse.down();
  await p.waitForTimeout(120+Math.random()*220);
  await p.mouse.up();
  await p.keyboard.up(k);
  if (Math.random()<0.06) { await p.mouse.click(600,400,{button:"right"}); }
  if (Math.random()<0.04) { await p.keyboard.press("Enter"); }
  frames++;
  if (frames%40===0) {
    const d=await p.evaluate(()=>window.__dbg());
    console.log(new Date().toISOString().slice(11,19), d.state, "fps",d.fps,"bands",d.bands,"bots",d.bots,"parts",d.parts,"step",d.step,"render",d.render, "mem", Math.round((performance).memory?.usedJSHeapSize/1e6||0));
  }
}
const heap = await p.evaluate(()=> (performance).memory ? Math.round(performance.memory.usedJSHeapSize/1e6) : -1);
console.log("heapMB", heap, "errors", errs.slice(0,10), "count", errs.length);
await b.close();server.close();
