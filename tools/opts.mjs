import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/o/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8144,r));
const b=await chromium.launch({args:["--no-sandbox"]});
for (const [w,h] of [[1440,810],[1024,640]]) {
  const p=await b.newPage({viewport:{width:w,height:h}});
  p.on("pageerror",e=>console.log("ERR",e.message));
  await p.goto("http://localhost:8144/o/",{waitUntil:"networkidle"});
  await p.waitForTimeout(1400);
  await p.keyboard.press("KeyO"); await p.waitForTimeout(400);
  await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(300);
  await p.screenshot({path:`shots/40-options-${w}.png`});
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await p.close();
}
console.log("ok");
await b.close();server.close();
