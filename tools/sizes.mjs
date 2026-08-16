import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/z/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8128,r));
const b=await chromium.launch({args:["--no-sandbox"]});
for (const [w,h] of [[1024,640],[1280,720],[1920,1080]]) {
  const p=await b.newPage({viewport:{width:w,height:h}});
  await p.goto("http://localhost:8128/z/",{waitUntil:"networkidle"});
  await p.waitForTimeout(1400);
  await p.evaluate(()=>localStorage.setItem("arcwire.save.v1", JSON.stringify({seenHelp:true,runs:5,wins:2,best:1,bestKills:44,totalKills:180,sfx:0,music:0})));
  await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1400);
  await p.screenshot({path:`shots/menu-${w}.png`});
  await p.keyboard.press("Enter"); await p.waitForTimeout(600);
  await p.evaluate(()=>window.__ff(50));
  await p.waitForTimeout(300);
  await p.screenshot({path:`shots/play-${w}.png`});
  await p.close();
}
await b.close();server.close();
console.log("ok");
