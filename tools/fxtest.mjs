import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/f/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8141,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage({viewport:{width:900,height:640}});
p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:8141/f/",{waitUntil:"networkidle"});
await p.waitForTimeout(1200);
await p.evaluate(()=>localStorage.setItem("arcwire.save.v1", JSON.stringify({seenHelp:true,sfx:0,music:0,bloom:false})));
await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1300);
await p.keyboard.press("Enter"); await p.waitForTimeout(3600);
for (const [name,scale,delay] of [["boom",1.4,110],["cinch",1.6,420],["mod",1.4,220],["clash",1.6,120],["land",1.6,180]]) {
  await p.evaluate(([n,s])=>window.__fx(n,s),[name,scale]);
  await p.waitForTimeout(delay);
  await p.screenshot({path:`shots/fx-${name}.png`});
  await p.waitForTimeout(1400);
}
console.log("done");
await b.close();server.close();
