import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/g/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8143,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage({viewport:{width:1440,height:810}});
p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:8143/g/",{waitUntil:"networkidle"});
await p.waitForTimeout(1200);
await p.evaluate(()=>localStorage.setItem("arcwire.save.v1", JSON.stringify({seenHelp:true,sfx:0,music:0,bloom:false})));
await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1400);
await p.keyboard.press("Enter"); await p.waitForTimeout(700);
await p.evaluate(()=>window.__ff(20));
await p.evaluate(()=>{ const w=window.__wref(); w.surgeT = 0.05; });
await p.evaluate(()=>window.__ff(1));
// teleport the player onto the surge cell
const got = await p.evaluate(()=>{
  const w=window.__wref(); if(!w) return "no ref";
  const s=w.pickups.find(q=>q.kind==="surge");
  if(!s) return "no surge";
  for(const b of w.pSquad.bots){ b.x=s.x+ (b.slot*10); b.y=s.y; }
  return {x:Math.round(s.x),y:Math.round(s.y)};
});
console.log("surge", got);
await p.waitForTimeout(700);
await p.screenshot({path:"shots/30-surge.png"});
console.log(await p.evaluate(()=>window.__dbg()));
await b.close();server.close();
