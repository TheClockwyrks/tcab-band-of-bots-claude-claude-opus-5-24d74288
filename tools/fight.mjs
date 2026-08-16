import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT=path.resolve("dist");const BASE="/b/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split("?")[0]);if(!u.startsWith(BASE)){r.writeHead(404);r.end();return;}const f=path.join(ROOT,u.slice(BASE.length)||"index.html");if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(r);});
await new Promise(r=>server.listen(8126,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage({viewport:{width:1440,height:810}});
p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:8126/b/",{waitUntil:"networkidle"});
await p.waitForTimeout(1200);
await p.evaluate(()=>localStorage.setItem("arcwire.save.v1", JSON.stringify({seenHelp:true,runs:3,wins:1,best:2,bestKills:31,totalKills:74,sfx:0,music:0})));
await p.reload({waitUntil:"networkidle"});
await p.waitForTimeout(1500);
await p.keyboard.press("Enter");
await p.waitForTimeout(700);
fs.mkdirSync("shots",{recursive:true});
const secs = +(process.argv[2]||60);
console.log("ff", await p.evaluate((s)=>window.__ff(s), secs));
// steer toward the nearest rival band using in-page state
await p.evaluate(()=>{ (window).__autoAim = true; });
for (let i=0;i<26;i++){
  const m = await p.evaluate(()=>window.__aimHint());
  if (m) { await p.mouse.move(m.mx, m.my); }
  await p.mouse.down();
  await p.evaluate(()=>{ (window).__hold = true; });
  await p.keyboard.down(m && m.key || "KeyW");
  await p.waitForTimeout(220);
  await p.keyboard.up(m && m.key || "KeyW");
}
await p.screenshot({path:"shots/11-fight.png"});
await p.mouse.up();
await p.keyboard.down("Tab"); await p.waitForTimeout(350);
await p.screenshot({path:"shots/12-map.png"});
await p.keyboard.up("Tab");
console.log(await p.evaluate(()=>window.__dbg()));
await b.close();server.close();
