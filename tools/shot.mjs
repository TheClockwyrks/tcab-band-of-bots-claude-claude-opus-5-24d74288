/* Playwright smoke-test / screenshot harness. Serves dist/ on a sub-path to prove
 * the build works from any base path, then drives the game and captures frames. */
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("dist");
const BASE = "/run-42/deep/";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".wav": "audio/wav", ".json": "application/json" };

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split("?")[0]);
  if (!u.startsWith(BASE)) { res.writeHead(404); res.end("no"); return; }
  let rel = u.slice(BASE.length) || "index.html";
  if (rel.endsWith("/")) rel += "index.html";
  const f = path.join(ROOT, rel);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("missing " + rel); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(8123, r));

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-gl=swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));

await page.goto(`http://localhost:8123${BASE}`, { waitUntil: "networkidle" });
await page.waitForTimeout(2500);
fs.mkdirSync("shots", { recursive: true });
await page.screenshot({ path: "shots/00-menu.png" });

// through the help screen into a run
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
await page.screenshot({ path: "shots/01-help.png" });
await page.keyboard.press("Enter");
await page.waitForTimeout(1500);
await page.screenshot({ path: "shots/02-drop.png" });

// drive around a bit
await page.mouse.move(900, 300);
await page.keyboard.down("KeyW");
await page.waitForTimeout(1200);
await page.keyboard.up("KeyW");
await page.mouse.down();
await page.waitForTimeout(900);
await page.mouse.up();
await page.screenshot({ path: "shots/03-play.png" });

const arg = process.argv[2];
const seconds = arg ? parseInt(arg, 10) : 12;
const samples = [];
for (let i = 0; i < seconds; i++) {
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(500);
  await page.keyboard.up("KeyD");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(500);
  await page.keyboard.up("KeyW");
  const s = await page.evaluate(() => (window).__dbg?.());
  if (s) samples.push(s);
}
await page.screenshot({ path: "shots/04-late.png" });
console.log("samples:", JSON.stringify(samples.slice(-6), null, 1));
console.log("errors:", errors.slice(0, 10));
await browser.close();
server.close();
