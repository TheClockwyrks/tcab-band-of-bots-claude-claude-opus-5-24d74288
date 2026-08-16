import { Input } from "./core/input";
import { audio } from "./core/audio";
import { loadImages, loadAudio, img } from "./core/assets";
import { clamp, approach, TAU } from "./core/math";
import { World, PlayerCmd } from "./game/world";
import { drawWorld, Camera } from "./game/render";
import { drawHud, text } from "./game/hud";
import { CFG, DIFFICULTIES, FORMATIONS, MODS, TEAM_COLORS } from "./game/config";
import { recolor } from "./game/fx";
import * as psys from "./game/psys";

type State = "menu" | "play" | "pause" | "over" | "help" | "options";

const app = document.getElementById("app")!;
const canvas = document.createElement("canvas");
app.appendChild(canvas);
const ctx = canvas.getContext("2d", { alpha: false })!;
const input = new Input(canvas);

let cw = 1280, ch = 720, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cw = app.clientWidth; ch = app.clientHeight;
  canvas.width = Math.floor(cw * dpr);
  canvas.height = Math.floor(ch * dpr);
  canvas.style.width = cw + "px";
  canvas.style.height = ch + "px";
}
addEventListener("resize", resize);
resize();

/* ------------------------------------------------------------------ state */

let state: State = "menu";
let world: World | null = null;
let cam: Camera = { x: 0, y: 0, scale: 1 };
let time = 0;
let menuT = 0;
let difficulty = 1;
let menuSel = 0;
let overT = 0;
let showMap = false;
let acc = 0;
let seenHelp = false;
let fpsSmooth = 60;
const perf = { step: 0, render: 0, hud: 0, post: 0 };
let bloomOn = true;
let bloomProbe = 0;

const SAVE_KEY = "arcwire.save.v1";
interface Save { runs: number; wins: number; best: number; bestKills: number; totalKills: number; longest: number; seenHelp: boolean; sfx: number; music: number; bloom: boolean; shake: number; }
let save: Save = { runs: 0, wins: 0, best: 99, bestKills: 0, totalKills: 0, longest: 0, seenHelp: false, sfx: 0.85, music: 0.6, bloom: true, shake: 1 };
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) save = { ...save, ...JSON.parse(raw) };
} catch { /* storage may be unavailable */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ } }

/* ------------------------------------------------------------------- boot */

const bootEl = document.getElementById("boot")!;
const bootBar = bootEl.querySelector("i") as HTMLElement;
const bootMsg = document.getElementById("bootmsg")!;

async function boot() {
  await loadImages((f) => { bootBar.style.width = `${f * 55}%`; });
  bootMsg.textContent = "warming the coils";
  await audio.init();
  audio.setSfxVolume(save.sfx); audio.setMusicVolume(save.music);
  await loadAudio(audio.ctx!, (f) => { bootBar.style.width = `${55 + f * 45}%`; });
  bootBar.style.width = "100%";
  seenHelp = save.seenHelp;
  bloomOn = save.bloom !== false;
  if (save.shake === undefined) save.shake = 1;
  bootEl.style.transition = "opacity .45s";
  bootEl.style.opacity = "0";
  setTimeout(() => bootEl.remove(), 500);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------- game setup */

function startRun() {
  audio.stopLoops();
  world = new World((Math.random() * 1e9) | 0, difficulty);
  world.fx.shakeScale = save.shake ?? 1;
  const p = world.player;
  cam.x = p.x; cam.y = p.y; cam.scale = 1;
  state = "play";
  overT = 0;
  bloomProbe = 0;
  audio.resume();
  audio.playMusic("battle", 2.0);

}

/* ------------------------------------------------------------------- loop */

let last = performance.now();
function frame(now: number) {
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(0.05, raw);
  time += dt;
  fpsSmooth = fpsSmooth * 0.92 + (1 / Math.max(0.0005, raw)) * 0.08;

  if (input.hit("KeyB")) { bloomOn = !bloomOn; bloomProbe = 0; save.bloom = bloomOn; persist(); }
  if (input.hit("KeyM")) {
    save.sfx = save.sfx > 0 ? 0 : 0.85;
    save.music = save.music > 0 ? 0 : 0.6;
    audio.setSfxVolume(save.sfx); audio.setMusicVolume(save.music);
    persist();
  }

  switch (state) {
    case "menu": updateMenu(dt); break;
    case "help": updateHelp(dt); break;
    case "options": updateOptions(dt); break;
    case "play": updatePlay(dt); break;
    case "pause": updatePause(dt); break;
    case "over": updateOver(dt); break;
  }

  input.endFrame();
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ menu */

function updateMenu(dt: number) {
  menuT += dt;
  audio.resume();
  if (audio.ctx?.state === "running") audio.playMusic("menu", 2.2, 0.9);

  if (input.hit("ArrowLeft") || input.hit("KeyA")) { menuSel = 0; difficulty = Math.max(0, difficulty - 1); audio.play("ui-move", { vol: 0.5 }); }
  if (input.hit("ArrowRight") || input.hit("KeyD")) { menuSel = 0; difficulty = Math.min(DIFFICULTIES.length - 1, difficulty + 1); audio.play("ui-move", { vol: 0.5 }); }
  if (input.hit("KeyH")) { state = "help"; audio.play("ui-select", { vol: 0.6 }); }
  if (input.hit("KeyO")) { state = "options"; optSel = 0; audio.play("ui-select", { vol: 0.6 }); }
  if (input.hit("Enter") || input.hit("Space") || input.mouse.leftPressed) {
    audio.play("ui-select", { vol: 0.8 });
    if (!seenHelp) { seenHelp = true; save.seenHelp = true; persist(); state = "help"; }
    else startRun();
  }
  drawMenu();
}

/* --------------------------------------------------------------- options */

let optSel = 0;
const OPTIONS = ["MUSIC", "SOUND", "NEON GLOW", "SCREEN SHAKE", "CLEAR CAREER", "BACK"];

function updateOptions(dt: number) {
  menuT += dt;
  audio.resume();
  if (input.hit("ArrowUp") || input.hit("KeyW")) { optSel = (optSel + OPTIONS.length - 1) % OPTIONS.length; audio.play("ui-move", { vol: 0.5 }); }
  if (input.hit("ArrowDown") || input.hit("KeyS")) { optSel = (optSel + 1) % OPTIONS.length; audio.play("ui-move", { vol: 0.5 }); }
  const left = input.hit("ArrowLeft") || input.hit("KeyA");
  const right = input.hit("ArrowRight") || input.hit("KeyD");
  const step = (v: number, d: number) => clamp(Math.round((v + d) * 10) / 10, 0, 1);
  if (left || right) {
    const d = right ? 0.1 : -0.1;
    if (optSel === 0) { save.music = step(save.music, d); audio.setMusicVolume(save.music); }
    if (optSel === 1) { save.sfx = step(save.sfx, d); audio.setSfxVolume(save.sfx); audio.play("ui-move", { vol: 0.6 }); }
    if (optSel === 2) { bloomOn = right; save.bloom = bloomOn; bloomProbe = 0; }
    if (optSel === 3) { save.shake = step(save.shake, d); }
    persist();
  }
  if (input.hit("Enter") || input.hit("Space")) {
    if (optSel === 4) {
      save = { ...save, runs: 0, wins: 0, best: 99, bestKills: 0, totalKills: 0, longest: 0 };
      persist();
      audio.play("denied", { vol: 0.6 });
    } else if (optSel === 5) { state = "menu"; audio.play("ui-select", { vol: 0.7 }); }
    else audio.play("ui-select", { vol: 0.5 });
  }
  if (input.hit("Escape") || input.hit("KeyO")) { state = "menu"; audio.play("ui-select", { vol: 0.7 }); }
  drawOptions();
}

function drawOptions() {
  bgGrid(0.7);
  text(ctx, "OPTIONS", cw / 2, Math.min(120, ch * 0.16), 38, "#a7f4ff", "center", 700, 12);
  const x = cw / 2 - 250, y0 = Math.min(210, ch * 0.30);
  for (let i = 0; i < OPTIONS.length; i++) {
    const yy = y0 + i * 46;
    const on = optSel === i;
    ctx.fillStyle = on ? "rgba(20,54,74,0.9)" : "rgba(8,16,28,0.55)";
    ctx.strokeStyle = on ? "#5fe6ff" : "rgba(110,190,230,0.18)";
    ctx.lineWidth = on ? 2 : 1;
    ctx.beginPath(); ctx.roundRect(x, yy - 22, 500, 38, 7); ctx.fill(); ctx.stroke();
    text(ctx, OPTIONS[i], x + 18, yy + 3, 17, on ? "#e9ffff" : "#7796a8", "left", 700, 2);
    let val = "";
    if (i === 0) val = `${Math.round(save.music * 100)}%`;
    if (i === 1) val = `${Math.round(save.sfx * 100)}%`;
    if (i === 2) val = bloomOn ? "ON" : "OFF";
    if (i === 3) val = `${Math.round(save.shake * 100)}%`;
    if (i === 4) val = save.runs > 0 ? `${save.runs} runs` : "empty";
    if (i === 5) val = "";
    text(ctx, val, x + 482, yy + 3, 16, on ? "#ffe066" : "#5c7285", "right", 700, 1);
    if (on && i < 4) {
      text(ctx, "\u25c0", x + 300, yy + 3, 14, "#5fe6ff", "left", 700);
      text(ctx, "\u25b6", x + 340, yy + 3, 14, "#5fe6ff", "left", 700);
    }
  }
  text(ctx, "\u2191 \u2193 select     \u2190 \u2192 adjust     ENTER apply     ESC back",
    cw / 2, Math.min(y0 + OPTIONS.length * 46 + 40, ch - 40), 13, "#4c6d80", "center", 600, 2);
}

function updateHelp(dt: number) {
  menuT += dt;
  audio.resume();
  if (!world && audio.ctx?.state === "running") audio.playMusic("menu", 1.6, 0.9);
  if (input.hit("Enter") || input.hit("Space") || input.mouse.leftPressed || input.hit("Escape")) {
    audio.play("ui-select", { vol: 0.8 });
    if (world && state === "help") { state = "play"; return; }
    startRun();
  }
  drawHelp();
}

/* ------------------------------------------------------------------ play */

function updatePlay(dt: number) {
  const w = world!;
  if (input.hit("Escape")) { state = "pause"; audio.stopLoops(); audio.play("ui-select", { vol: 0.6 }); drawPause(); return; }
  showMap = input.down("Tab");

  if (w.intro > 0 && (input.anyHit() || input.mouse.rightPressed)) w.intro = Math.min(w.intro, 0.35);
  const cmd = readCmd(dt, w);
  let slow = 1;
  if (w.hitStop > 0) { w.hitStop -= dt; slow = 0.2; }
  acc += dt * slow;
  let steps = 0;
  const H = 1 / 60;
  const t0 = performance.now();
  while (acc >= H && steps < 4) {
    w.step(H, cmd); acc -= H; steps++;
    // edge-triggered and per-frame inputs must only land on the first sub-step
    cmd.mark = false; cmd.cinch = false; cmd.formation = -1; cmd.radiusDelta = 0;
  }
  const t1 = performance.now();

  updateCamera(dt, w);
  audio.listener.x = cam.x; audio.listener.y = cam.y;
  if (!w.over && w.squadsAlive <= 6) audio.playMusic("final", 2.5);

  render(w);
  const t2 = performance.now();
  drawHud(ctx, w, cw, ch, time, input.mouse, showMap, cam);
  const t3 = performance.now();
  perf.step = perf.step * 0.9 + (t1 - t0) * 0.1;
  perf.render = perf.render * 0.9 + (t2 - t1) * 0.1;
  perf.hud = perf.hud * 0.9 + (t3 - t2) * 0.1;
  if (w.over) {
    state = "over"; overT = 0;
    save.runs++;
    if (w.won) save.wins++;
    save.best = Math.min(save.best, w.placement || 99);
    save.bestKills = Math.max(save.bestKills, w.pSquad.kills);
    save.totalKills += w.pSquad.kills;
    save.longest = Math.max(save.longest, w.time);
    persist();
  }
}

function readCmd(dt: number, w: World): PlayerCmd {
  const s = cam.scale;
  const aimX = cam.x + (input.mouse.x - cw / 2) / s;
  const aimY = cam.y + (input.mouse.y - ch / 2) / s;
  let mx = 0, my = 0;
  if (input.down("KeyA") || input.down("ArrowLeft")) mx -= 1;
  if (input.down("KeyD") || input.down("ArrowRight")) mx += 1;
  if (input.down("KeyW") || input.down("ArrowUp")) my -= 1;
  if (input.down("KeyS") || input.down("ArrowDown")) my += 1;
  let form: number = -1;
  if (input.hit("Digit1")) form = 0;
  if (input.hit("Digit2")) form = 1;
  if (input.hit("Digit3")) form = 2;
  if (input.hit("KeyF")) form = (w.pSquad.formation + 1) % 3;
  let rd = 0;
  if (input.down("KeyQ")) rd -= CFG.radiusRate * dt;
  if (input.down("KeyE")) rd += CFG.radiusRate * dt;
  if (input.wheel) rd -= input.wheel * 0.32;
  return {
    mx, my, aimX, aimY,
    spin: input.mouse.left,
    boost: input.down("ShiftLeft") || input.down("ShiftRight"),
    cinch: input.hit("Space"),
    mark: input.mouse.rightPressed,
    formation: form as any,
    radiusDelta: rd,
  };
}

function updateCamera(dt: number, w: World) {
  const sq = w.pSquad;
  const f = FORMATIONS[sq.formation];
  const ax = w.anchorX(sq), ay = w.anchorY(sq);
  const R = w.effRadius(sq);
  const tx = ax + Math.cos(sq.aimAng) * f.a * R * 0.62;
  const ty = ay + Math.sin(sq.aimAng) * f.a * R * 0.62;
  cam.x = approach(cam.x, tx, 7, dt);
  cam.y = approach(cam.y, ty, 7, dt);
  const spread = Math.max(f.a, f.b) * sq.radius;
  const base = Math.min(cw / 1520, ch / 860);
  let zoom = clamp(1.06 - (spread - 120) / 900, 0.66, 1.1);
  if (w.intro > 0) {
    const k = clamp(w.intro / CFG.introTime, 0, 1);
    zoom *= 0.52 + 0.48 * (1 - k * k);
  }
  cam.scale = approach(cam.scale, base * zoom, w.intro > 0 ? 2.4 : 4, dt);
}

function render(w: World) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#05070f";
  ctx.fillRect(0, 0, cw, ch);
  drawWorld(ctx, w, cam, cw, ch, time);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  post();
}

/** Cheap screen-space finish: additive bloom, scanlines and a corner vignette. */
let scanline: CanvasPattern | null = null;
const bloomA = document.createElement("canvas");
const bloomB = document.createElement("canvas");
function bloom() {
  const bw = Math.max(2, Math.floor(cw / 5)), bh = Math.max(2, Math.floor(ch / 5));
  if (bloomA.width !== bw || bloomA.height !== bh) {
    bloomA.width = bw; bloomA.height = bh;
    bloomB.width = Math.max(2, bw >> 1); bloomB.height = Math.max(2, bh >> 1);
  }
  const ga = bloomA.getContext("2d")!;
  const gb = bloomB.getContext("2d")!;
  ga.globalCompositeOperation = "source-over";
  ga.clearRect(0, 0, bw, bh);
  ga.drawImage(canvas, 0, 0, bw, bh);
  gb.clearRect(0, 0, bloomB.width, bloomB.height);
  gb.drawImage(bloomA, 0, 0, bloomB.width, bloomB.height);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.25;
  ctx.drawImage(bloomA, 0, 0, cw, ch);
  ctx.globalAlpha = 0.20;
  ctx.drawImage(bloomB, 0, 0, cw, ch);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function post() {
  if (bloomOn) {
    const p0 = performance.now();
    bloom();
    const cost = performance.now() - p0;
    perf.post = perf.post * 0.85 + cost * 0.15;
    // Bloom is a luxury: if this machine cannot afford it, drop it for good.
    if (++bloomProbe > 130 && perf.post > 4.5) { bloomOn = false; save.bloom = false; persist(); }
  }
  if (!scanline) {
    const c = document.createElement("canvas");
    c.width = 1; c.height = 3;
    const g = c.getContext("2d")!;
    g.fillStyle = "rgba(0,0,0,0.20)"; g.fillRect(0, 0, 1, 1);
    g.fillStyle = "rgba(0,0,0,0)"; g.fillRect(0, 1, 1, 2);
    scanline = ctx.createPattern(c, "repeat");
  }
  ctx.globalAlpha = 0.30;
  ctx.fillStyle = scanline!;
  ctx.fillRect(0, 0, cw, ch);
  ctx.globalAlpha = 1;
  const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.36, cw / 2, ch / 2, Math.max(cw, ch) * 0.72);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);
}

/* ----------------------------------------------------------------- pause */

function updatePause(dt: number) {
  if (input.hit("Escape") || input.hit("Enter")) { state = "play"; return; }
  if (input.hit("KeyH")) { state = "help"; return; }
  if (input.hit("KeyR")) { audio.play("ui-select", { vol: 0.7 }); startRun(); return; }
  if (input.hit("KeyX")) { state = "menu"; audio.fadeOutAll(0.5); world = null; return; }
  if (input.hit("BracketLeft")) { save.music = clamp(save.music - 0.1, 0, 1); audio.setMusicVolume(save.music); persist(); }
  if (input.hit("BracketRight")) { save.music = clamp(save.music + 0.1, 0, 1); audio.setMusicVolume(save.music); persist(); }
  if (input.hit("Minus")) { save.sfx = clamp(save.sfx - 0.1, 0, 1); audio.setSfxVolume(save.sfx); persist(); }
  if (input.hit("Equal")) { save.sfx = clamp(save.sfx + 0.1, 0, 1); audio.setSfxVolume(save.sfx); persist(); }
  drawPause();
}

/* ------------------------------------------------------------------ over */

const IDLE_CMD: any = { mx: 0, my: 0, aimX: 0, aimY: 0, spin: false, boost: false, cinch: false, mark: false, formation: -1, radiusDelta: 0 };

function updateOver(dt: number) {
  overT += dt;
  const w = world!;
  // the yard does not stop for you: keep simulating so the winner is decided on screen
  if (w.squadsAlive > 1) {
    IDLE_CMD.aimX = w.anchorX(w.pSquad) + 200;
    IDLE_CMD.aimY = w.anchorY(w.pSquad);
    acc += dt;
    let steps = 0;
    while (acc >= 1 / 60 && steps < 3) { w.step(1 / 60, IDLE_CMD); acc -= 1 / 60; steps++; }
  } else {
    w.fx.update(dt);
  }
  updateCamera(dt, w);
  render(w);
  drawOver(w);
  if (overT > 1.2 && (input.hit("Enter") || input.hit("Space") || input.mouse.leftPressed)) {
    audio.play("ui-select", { vol: 0.8 });
    startRun();
  }
  if (overT > 0.6 && input.hit("Escape")) { state = "menu"; world = null; audio.fadeOutAll(0.6); }
}

/* --------------------------------------------------------------- screens */

function bgGrid(alpha = 1) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, ch);
  g.addColorStop(0, "#070d1a"); g.addColorStop(1, "#04060d");
  ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
  ctx.strokeStyle = `rgba(90,180,220,${0.05 * alpha})`;
  ctx.lineWidth = 1;
  const step = 54;
  const off = (menuT * 14) % step;
  ctx.beginPath();
  for (let x = -step + off; x < cw + step; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, ch); }
  for (let y = -step + off; y < ch + step; y += step) { ctx.moveTo(0, y); ctx.lineTo(cw, y); }
  ctx.stroke();
}

/** Decorative loop of four bots orbiting the title — the game's motif. */
function menuBand(x: number, y: number, r: number, t: number) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const a = t * 0.55 + (i / 4) * TAU;
    pts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.40 });
  }
  ctx.globalCompositeOperation = "lighter";
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const p = pts[i], q = pts[(i + 1) % 4];
      ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = pass === 0 ? "#0d3a52" : pass === 1 ? "#5fe6ff" : "#a7f4ff";
    ctx.globalAlpha = pass === 0 ? 0.5 : pass === 1 ? 0.5 : 0.7;
    ctx.lineWidth = pass === 0 ? 16 : pass === 1 ? 5 : 2;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  const im = img("bot-lead-player") || img("bot-player");
  for (let i = 0; i < 4; i++) {
    const p = pts[i];
    const sprite = i === 0 ? (img("bot-lead-player") || im) : (img("bot-player") || im);
    if (!sprite) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(t * 0.55 + (i / 4) * TAU + Math.PI / 2 + 0.4);
    const s = i === 0 ? 54 : 46;
    ctx.drawImage(sprite, -s / 2, -s / 2, s, s);
    ctx.restore();
  }
}

function drawMenu() {
  bgGrid();
  const logo = img("logo");
  menuBand(cw / 2, ch * 0.28, Math.min(330, cw * 0.26), menuT);
  if (logo) {
    const lw = Math.min(560, cw * 0.56), lh = lw * (logo.height / logo.width);
    ctx.drawImage(logo, cw / 2 - lw / 2, ch * 0.28 - lh / 2, lw, lh);
  } else {
    text(ctx, "ARCWIRE", cw / 2, ch * 0.32, 76, "#a7f4ff", "center", 700, 14);
  }
  text(ctx, "128 BOTS · 32 BANDS · ONE WIRE LEFT LIVE", cw / 2, ch * 0.28 + Math.min(172, ch * 0.20), 15, "#6ea8c4", "center", 600, 6);

  // difficulty picker
  const y = Math.min(ch * 0.60, ch * 0.28 + Math.min(172, ch * 0.20) + 74);
  text(ctx, "THREAT LEVEL", cw / 2, y - 34, 12, "#4d788a", "center", 700, 5);
  for (let i = 0; i < DIFFICULTIES.length; i++) {
    const d = DIFFICULTIES[i];
    const x = cw / 2 + (i - 1) * 210;
    const on = difficulty === i;
    ctx.fillStyle = on ? "rgba(20,54,74,0.9)" : "rgba(8,16,28,0.7)";
    ctx.strokeStyle = on ? "#5fe6ff" : "rgba(110,190,230,0.2)";
    ctx.lineWidth = on ? 2 : 1;
    ctx.beginPath(); ctx.roundRect(x - 96, y - 22, 192, 58, 8); ctx.fill(); ctx.stroke();
    text(ctx, d.name, x, y + 2, 21, on ? "#e9ffff" : "#6d8ba0", "center", 700, 3);
    text(ctx, d.blurb, x, y + 22, 12, on ? "#7fc3dc" : "#4c6274", "center", 600, 1);
  }
  text(ctx, "A / D  or  ← →  to choose", cw / 2, y + 62, 13, "#4c6d80", "center", 600, 2);

  const promptY = Math.min(ch * 0.86, ch - 118);
  const pulse = 0.65 + Math.sin(menuT * 3.2) * 0.35;
  ctx.globalAlpha = pulse;
  text(ctx, "PRESS  ENTER  TO DROP", cw / 2, promptY, 26, "#ffe066", "center", 700, 8);
  ctx.globalAlpha = 1;
  text(ctx, "H — how to play        O — options        M — mute", cw / 2, promptY + 28, 13, "#5b7d92", "center", 600, 3);

  // career stats
  if (save.runs > 0) {
    const stats = [
      ["RUNS", `${save.runs}`],
      ["WINS", `${save.wins}`],
      ["BEST PLACE", save.best < 99 ? `#${save.best}` : "—"],
      ["BEST KILLS", `${save.bestKills}`],
      ["TOTAL KILLS", `${save.totalKills}`],
    ];
    const wdt = Math.min(150, cw / 6);
    const x0 = cw / 2 - (stats.length * wdt) / 2;
    for (let i = 0; i < stats.length; i++) {
      text(ctx, stats[i][1], x0 + i * wdt + wdt / 2, ch - 46, 22, "#8fd6ef", "center", 700, 1);
      text(ctx, stats[i][0], x0 + i * wdt + wdt / 2, ch - 28, 10, "#456a7e", "center", 700, 3);
    }
  }
}

const HELP_ROWS: [string, string][] = [
  ["W A S D", "drive your chassis"],
  ["MOUSE", "steer the band — your loop leans toward the cursor"],
  ["HOLD LEFT MOUSE", "SPIN the band: the wires whip around and shred"],
  ["RIGHT MOUSE", "MARK — the whole band focuses fire there"],
  ["1 / 2 / 3", "RING · LANCE · GUARD formation"],
  ["Q / E or WHEEL", "tighten or widen the band's span"],
  ["SHIFT", "dash — a wire ram, +50% cut while dashing"],
  ["SPACE", "CINCH — collapse the loop on everything inside"],
  ["TAB", "map     ESC — pause     M — mute"],
];

function drawHelp() {
  bgGrid(0.7);
  text(ctx, "HOW TO PLAY", cw / 2, 76, 34, "#a7f4ff", "center", 700, 10);
  text(ctx, "You have no gun. Your three bots and the live wire strung between you ARE the weapon.",
    cw / 2, 108, 16, "#8fc0d6", "center", 600, 1);
  text(ctx, "Drag the loop through rivals to cut them. Trap them inside it and CINCH.",
    cw / 2, 130, 16, "#8fc0d6", "center", 600, 1);

  const rowH = ch < 700 ? 30 : 36;
  const x = cw / 2 - 350, y0 = ch < 700 ? 158 : 176;
  for (let i = 0; i < HELP_ROWS.length; i++) {
    const yy = y0 + i * rowH;
    ctx.fillStyle = i % 2 ? "rgba(10,20,34,0.5)" : "rgba(14,28,44,0.5)";
    ctx.fillRect(x, yy - 20, 700, rowH - 4);
    text(ctx, HELP_ROWS[i][0], x + 14, yy, 16, "#ffe066", "left", 700, 1.5);
    text(ctx, HELP_ROWS[i][1], x + 250, yy, 16, "#bfe0ef", "left", 600, 0.5);
  }
  const y1 = y0 + HELP_ROWS.length * rowH + 26;
  text(ctx, "WIRE ENERGY drains when you spin, cut, clash or block. Empty it and your wire dies for a few seconds.",
    cw / 2, y1, 14, "#7fa8bd", "center", 600, 0.5);
  text(ctx, "Downed bots eject a CORE. Stand near a teammate's core to reboot them — they will do the same for you.",
    cw / 2, y1 + 22, 14, "#7fa8bd", "center", 600, 0.5);
  text(ctx, "Wipe a band and it drops a WIRE MOD. Drive over it — it upgrades all four of you instantly.",
    cw / 2, y1 + 44, 14, "#7fa8bd", "center", 600, 0.5);
  text(ctx, "A SURGE CELL drops into the ring every minute or so: free wire energy to whoever takes it.",
    cw / 2, y1 + 66, 14, "#7fa8bd", "center", 600, 0.5);
  const pulse = 0.6 + Math.sin(menuT * 3.4) * 0.4;
  ctx.globalAlpha = pulse;
  text(ctx, "ENTER TO CONTINUE", cw / 2, ch - 48, 22, "#ffe066", "center", 700, 7);
  ctx.globalAlpha = 1;
}

function drawPause() {
  ctx.fillStyle = "rgba(3,7,14,0.78)";
  ctx.fillRect(0, 0, cw, ch);
  text(ctx, "PAUSED", cw / 2, ch / 2 - 110, 44, "#a7f4ff", "center", 700, 12);
  const rows = [
    "ESC — resume",
    "R — restart run",
    "H — how to play",
    "X — quit to menu",
    `[ ] — music ${Math.round(save.music * 100)}%    - = — sfx ${Math.round(save.sfx * 100)}%    B — glow ${bloomOn ? "on" : "off"}`,
  ];
  for (let i = 0; i < rows.length; i++) {
    text(ctx, rows[i], cw / 2, ch / 2 - 40 + i * 32, 18, i === 4 ? "#6e93a8" : "#cfe9ff", "center", 600, 2);
  }
  if (world) {
    text(ctx, `${world.squadsAlive} BANDS LEFT · ${world.pSquad.kills} KILLS · ${fmtTime(world.time)}`,
      cw / 2, ch / 2 + 140, 15, "#5f8398", "center", 700, 3);
  }
}

function fmtTime(t: number) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function drawOver(w: World) {
  const a = clamp(overT / 0.9, 0, 1);
  ctx.fillStyle = `rgba(3,7,14,${0.8 * a})`;
  ctx.fillRect(0, 0, cw, ch);
  const won = w.won;
  const title = won ? "LAST BAND LIVE" : `BAND DOWN`;
  const col = won ? "#5affc0" : "#ff6a6a";
  ctx.globalAlpha = a;
  text(ctx, title, cw / 2, ch / 2 - 148, 52, col, "center", 700, 12);
  text(ctx, won ? "the yard is yours" : `placed #${w.placement} of ${CFG.squads}`, cw / 2, ch / 2 - 114, 18, "#9fc3d6", "center", 600, 3);

  const rows: [string, string][] = [
    ["PLACEMENT", won ? "#1" : `#${w.placement}`],
    ["BOTS DOWNED", `${w.pSquad.kills}`],
    ["BANDS WIPED", `${w.pSquad.tier}`],
    ["BEST CUT", `${w.bestCombo}x`],
    ["SURVIVED", fmtTime(w.time)],
  ];
  // panel behind the numbers so the live yard stays visible but never illegible
  const panelW = Math.min(820, cw - 80), panelH = 232;
  const panelX = cw / 2 - panelW / 2, panelY = ch / 2 - 76;
  ctx.fillStyle = "rgba(4,8,15,0.93)";
  ctx.strokeStyle = "rgba(120,200,230,0.28)";
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(panelX, panelY, panelW, panelH, 10); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cw / 2, panelY + 18); ctx.lineTo(cw / 2, panelY + panelH - 18);
  ctx.strokeStyle = "rgba(120,200,230,0.16)"; ctx.stroke();
  const colX = panelX + 24;
  const y0 = panelY + 46;
  for (let i = 0; i < rows.length; i++) {
    const yy = y0 + i * 30;
    text(ctx, rows[i][0], colX + 190, yy, 16, "#6e93a8", "right", 700, 2);
    text(ctx, rows[i][1], colX + 212, yy, 20, "#e9ffff", "left", 700, 1);
  }
  const mods = Object.keys(w.pSquad.mods).filter((k) => w.pSquad.mods[k] > 0);
  text(ctx, mods.length ? "WIRE MODS" : "NO MODS RECOVERED", colX + 190, y0 + rows.length * 30 + 6, 12, "#4c6d80", "right", 700, 3);
  for (let i = 0; i < mods.length; i++) {
    const m = MODS.find((mm) => mm.key === mods[i])!;
    const im = img(m.icon);
    const x = colX + 212 + (i % 6) * 32;
    if (im) ctx.drawImage(im, x, y0 + rows.length * 30 - 12 + Math.floor(i / 6) * 32, 28, 28);
  }

  // standings: who actually did the damage out there
  const board = w.squads.slice().sort((a, b) => b.kills - a.kills || b.placement - a.placement).slice(0, 6);
  const bx = cw / 2 + 34;
  text(ctx, "TOP BANDS", bx, y0 - 20, 12, "#4c6d80", "left", 700, 4);
  for (let i = 0; i < board.length; i++) {
    const sq = board[i];
    const yy = y0 + i * 26;
    const mine = sq.isPlayer;
    const col = mine ? "#e9ffff" : (sq.elite ? "#7fffd8" : TEAM_COLORS[sq.color].main);
    ctx.globalAlpha = a * (mine ? 1 : 0.8);
    text(ctx, `${i + 1}`, bx, yy, 14, "#4c6d80", "left", 700, 1);
    text(ctx, `${sq.elite ? "\u25c6 " : ""}${sq.name}`, bx + 24, yy, 15, col, "left", 700, 1);
    text(ctx, `${sq.kills}`, bx + 230, yy, 15, "#8fb6d6", "right", 700, 1);
    text(ctx, sq.eliminated ? `#${sq.placement}` : "alive", bx + 300, yy, 13, sq.eliminated ? "#5c7285" : "#5affc0", "right", 600, 1);
    ctx.globalAlpha = a;
  }
  if (overT > 1.2) {
    const pulse = 0.6 + Math.sin(overT * 3.4) * 0.4;
    ctx.globalAlpha = a * pulse;
    text(ctx, "ENTER — DROP AGAIN", cw / 2, ch - 74, 24, "#ffe066", "center", 700, 7);
    ctx.globalAlpha = a;
    text(ctx, w.squadsAlive > 1 ? `ESC — menu     ·     ${w.squadsAlive} bands still fighting` : "ESC — menu", cw / 2, ch - 46, 14, "#5b7d92", "center", 600, 3);
  }
  ctx.globalAlpha = 1;
}

(window as any).__fx = (name: string, scale = 1) => {
  if (!world) return;
  psys.play(world.fx, name, world.player.x, world.player.y, { scale });
};
(window as any).__wref = () => world;
(window as any).__aimHint = () => {
  const w = world; if (!w) return null;
  const p = w.player;
  let best: any = null, bd = Infinity;
  for (const o of w.squads) {
    if (o.isPlayer || o.eliminated) continue;
    const d = Math.hypot(w.anchorX(o) - p.x, w.anchorY(o) - p.y);
    if (d < bd) { bd = d; best = o; }
  }
  if (!best) return null;
  const dx = w.anchorX(best) - p.x, dy = w.anchorY(best) - p.y;
  const a = Math.atan2(dy, dx);
  const key = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "KeyD" : "KeyA") : (dy > 0 ? "KeyS" : "KeyW");
  return { mx: cw / 2 + Math.cos(a) * 260, my: ch / 2 + Math.sin(a) * 260, key, d: Math.round(bd) };
};
(window as any).__CFG = CFG;
(window as any).__ff = (secs: number) => {
  const w = world; if (!w) return "no world";
  for (let i = 0; i < secs * 60; i++) {
    const p = w.player;
    let near = Infinity, tx = w.zone.cx, ty = w.zone.cy;
    for (const o of w.squads) {
      if (o.isPlayer || o.eliminated) continue;
      const d = Math.hypot(w.anchorX(o) - p.x, w.anchorY(o) - p.y);
      if (d < near) { near = d; }
    }
    const a = Math.atan2(ty - p.y, tx - p.x);
    const cmd: any = {
      mx: Math.cos(a), my: Math.sin(a), aimX: tx, aimY: ty,
      spin: false, boost: false, cinch: false, mark: false, formation: -1, radiusDelta: 0,
    };
    w.step(1 / 60, cmd);
    if (w.over) break;
  }
  return { bands: w.squadsAlive, bots: w.botsAlive, over: w.over };
};

/** Drives the player band with a simple bot so balance can be measured. */
(window as any).__simPlayer = (secs = 500, diff = 1, seed = 7) => {
  const w = new World(seed, diff);
  const H = 1 / 60;
  let cinchWanted = false;
  let form = 0;
  for (let i = 0; i < secs * 60; i++) {
    const sq = w.pSquad;
    const p = w.player;
    const hp = w.squadHp(sq);
    let near = Infinity, tgt: any = null;
    for (const o of w.squads) {
      if (o === sq || o.eliminated) continue;
      const d = Math.hypot(w.anchorX(o) - p.x, w.anchorY(o) - p.y);
      if (d < near) { near = d; tgt = o; }
    }
    const scared = hp < 0.48 || sq.alive < 2;
    let tx = w.zone.cx, ty = w.zone.cy;
    if (tgt && !scared) { tx = w.anchorX(tgt); ty = w.anchorY(tgt); }
    else if (tgt && scared) {
      const a = Math.atan2(p.y - w.anchorY(tgt), p.x - w.anchorX(tgt));
      tx = p.x + Math.cos(a) * 700; ty = p.y + Math.sin(a) * 700;
    }
    const dz = Math.hypot(tx - w.zone.cx, ty - w.zone.cy);
    if (dz > w.zone.r - 260) { const k = (w.zone.r - 260) / dz; tx = w.zone.cx + (tx - w.zone.cx) * k; ty = w.zone.cy + (ty - w.zone.cy) * k; }
    const ang = Math.atan2(ty - p.y, tx - p.x);
    const d = Math.hypot(tx - p.x, ty - p.y);
    const aimAng = tgt ? Math.atan2(w.anchorY(tgt) - p.y, w.anchorX(tgt) - p.x) : ang;
    const wantForm = scared ? 2 : (near > 700 ? 1 : 0);
    const cmd: any = {
      mx: p.alive && d > 70 ? Math.cos(ang) : 0,
      my: p.alive && d > 70 ? Math.sin(ang) : 0,
      aimX: p.x + Math.cos(aimAng) * 400, aimY: p.y + Math.sin(aimAng) * 400,
      spin: !scared && near < 320 && sq.energy > 22,
      boost: near < 700 && near > 240,
      cinch: cinchWanted, mark: i % 150 === 0,
      formation: wantForm !== form ? ((form = wantForm) as any) : -1,
      radiusDelta: 0,
    };
    cinchWanted = sq.cinchCharge >= 100 && near < 280;
    w.step(H, cmd);
    if (w.over) break;
  }
  return { t: Math.round(w.time), place: w.placement || w.pSquad.placement, won: w.won, kills: w.pSquad.kills, bands: w.squadsAlive, alive: w.pSquad.alive };
};

(window as any).__sim = (secs = 420, diff = 1, seed = 12345) => {
  const w = new World(seed, diff);
  const cmd: any = { mx: 0, my: 0, aimX: 0, aimY: 0, spin: false, boost: false, cinch: false, mark: false, formation: -1, radiusDelta: 0 };
  const H = 1 / 60;
  const log: any[] = [];
  let last1 = -1;
  for (let i = 0; i < secs * 60; i++) {
    w.step(H, cmd);
    const sec = Math.floor(w.time);
    if (sec % 30 === 0 && sec !== last1) { last1 = sec; log.push(`${sec}s ${w.squadsAlive}b ${w.botsAlive}u`); }
    if (w.squadsAlive <= 1) break;
  }
  const dmg: any = {}; for (const k in w.dmgStat) dmg[k] = Math.round(w.dmgStat[k]);
  return { log, dmg, t: Math.round(w.time), bands: w.squadsAlive, playerOut: w.pSquad.eliminated, playerAt: Math.round(w.pSquad.placement) };
};

(window as any).__dbg = () => ({
  state, fps: Math.round(fpsSmooth),
  bots: world?.botsAlive, bands: world?.squadsAlive,
  bullets: world?.bullets.filter((b) => b.active).length,
  parts: world?.fx.parts.length,
  t: world ? Math.round(world.time) : 0,
  hp: world ? Math.round(world.player.hp) : 0,
  kills: world?.pSquad.kills,
  radius: world?.pSquad.radius, eff: world ? Math.round(world.effRadius(world.pSquad)) : 0, cinch: world?.pSquad.cinchState, form: world?.pSquad.formation,
  slots: world ? world.pSquad.bots.map(b=>[Math.round(b.x-world!.player.x),Math.round(b.y-world!.player.y)]) : [],
  step: +perf.step.toFixed(2), render: +perf.render.toFixed(2), hud: +perf.hud.toFixed(2), post: +perf.post.toFixed(2), bloom: bloomOn,
});

for (const ev of ["pointerdown", "keydown", "touchstart"]) {
  addEventListener(ev, () => audio.resume(), { once: false, passive: true });
}

boot();
