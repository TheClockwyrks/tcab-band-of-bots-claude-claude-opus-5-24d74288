import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/i/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8140,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage({viewport:{width:1440,height:810}});
p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:8140/i/",{waitUntil:"networkidle"});
await p.waitForTimeout(1300);
await p.evaluate(()=>localStorage.setItem("arcwire.save.v1", JSON.stringify({seenHelp:true,sfx:0,music:0})));
await p.reload({waitUntil:"networkidle"}); await p.waitForTimeout(1400);
await p.keyboard.press("Enter");
for (const ms of [250, 700, 1300, 2100, 3200]) {
  await p.waitForTimeout(400);
  await p.screenshot({path:`shots/drop-${ms}.png`});
}
console.log(await p.evaluate(()=>window.__dbg()));
await b.close();server.close();
