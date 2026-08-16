import { chromium } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT = path.resolve("dist"); const BASE = "/b/";
const MIME={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".wav":"audio/wav"};
const server=http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split("?")[0]);if(!u.startsWith(BASE)){res.writeHead(404);res.end();return;}let rel=u.slice(BASE.length)||"index.html";const f=path.join(ROOT,rel);if(!fs.existsSync(f)){res.writeHead(404);res.end();return;}res.writeHead(200,{"content-type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(res);});
await new Promise(r=>server.listen(8124,r));
const b=await chromium.launch({args:["--no-sandbox"]});
const p=await b.newPage();
p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:8124/b/",{waitUntil:"networkidle"});
await p.waitForTimeout(1200);
const patch = process.argv[2] ? JSON.parse(process.argv[2]) : {};
for (const seed of [1,2,3]) {
  const r = await p.evaluate(([s,pt])=>{Object.assign(window.__CFG, pt); return window.__sim(600,1,s);}, [seed,patch]);
  console.log("seed",seed,"end",r.t+"s","bands",r.bands,"playerOut",r.playerOut,"@",r.playerAt, r.dmg?JSON.stringify(r.dmg):"");
  console.log("  ", r.log.join(" | "));
}
await b.close(); server.close();
