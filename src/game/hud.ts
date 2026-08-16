import { img } from "../core/assets";
import { TAU, clamp } from "../core/math";
import { CFG, FORMATIONS, MODS, TEAM_COLORS, HEAVY_SLOT } from "./config";
import { World } from "./world";
import { recolor } from "./fx";

const FONT = (size: number, weight = 700) => `${weight} ${size}px Rajdhani, Bahnschrift, "DIN Alternate", sans-serif`;

export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", weight = 700, track = 0) {
  ctx.font = FONT(size, weight);
  ctx.textAlign = track ? "left" : align;
  ctx.fillStyle = color;
  if (track) {
    let total = 0;
    for (const ch of s) total += ctx.measureText(ch).width + track;
    let cx = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
    for (const ch of s) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + track; }
  } else {
    ctx.fillText(s, x, y);
  }
  ctx.textAlign = "left";
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.55, stroke = "rgba(110,190,230,0.28)") {
  ctx.fillStyle = `rgba(6,12,22,${alpha})`;
  ctx.beginPath();
  const r = 6;
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke();
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string, bg = "rgba(255,255,255,0.09)") {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
}

export function drawHud(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number, mouse: { x: number; y: number }, showMap: boolean, cam?: { x: number; y: number; scale: number }) {
  const sq = w.pSquad;

  drawVignette(ctx, w, cw, ch, t);
  if (cam) drawEdgeMarkers(ctx, w, cw, ch, t, cam);
  drawRoster(ctx, w, t);
  drawTop(ctx, w, cw, t);
  drawBottom(ctx, w, cw, ch, t);
  drawMods(ctx, w, ch);
  drawFeed(ctx, w, cw, ch);
  drawToasts(ctx, w, cw, ch, t);
  drawMinimap(ctx, w, cw, ch, t);
  if (showMap) drawFullMap(ctx, w, cw, ch, t);
  if (!w.player.alive && w.player.coreTimer > 0) drawDownState(ctx, w, cw, ch, t);
  if (w.intro > 0) drawIntro(ctx, w, cw, ch);
  drawReticle(ctx, w, mouse, t);
}

/** Title card over the drop. */
function drawIntro(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number) {
  const k = clamp(w.intro / CFG.introTime, 0, 1);
  const a = clamp(Math.min(k * 3.2, (1 - k) * 4.5 + 0.15), 0, 1);
  ctx.globalAlpha = a * 0.55;
  ctx.fillStyle = "#03060c";
  ctx.fillRect(0, ch * 0.5 - 92, cw, 176);
  ctx.globalAlpha = a;
  text(ctx, "SALVAGE SECTOR NINE", cw / 2, ch * 0.5 - 34, 38, "#a7f4ff", "center", 700, 12);
  text(ctx, "32 BANDS DROPPING · 128 CHASSIS LIVE", cw / 2, ch * 0.5 + 4, 16, "#7fb3c8", "center", 600, 5);
  text(ctx, "THE COLLAPSE BEGINS IN " + Math.ceil(CFG.zonePrep) + " SECONDS", cw / 2, ch * 0.5 + 34, 13, "#ff9a5c", "center", 700, 4);
  ctx.globalAlpha = a * 0.6;
  text(ctx, "any key to skip", cw / 2, ch * 0.5 + 66, 12, "#4f6c7e", "center", 600, 3);
  ctx.globalAlpha = 1;
}

function drawVignette(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number) {
  const hp = w.player.alive ? w.player.hp / w.player.maxHp : 0;
  const hurt = clamp(1 - hp / 0.55, 0, 1);
  if (hurt > 0.02) {
    const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.28, cw / 2, ch / 2, Math.max(cw, ch) * 0.62);
    g.addColorStop(0, "rgba(255,40,40,0)");
    g.addColorStop(1, `rgba(255,30,40,${0.42 * hurt * (0.75 + Math.sin(t * 6) * 0.25)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
  }
  const z = w.zone;
  const px = w.anchorX(w.pSquad), py = w.anchorY(w.pSquad);
  if (z.stage >= 0 && Math.hypot(px - z.cx, py - z.cy) > z.r) {
    ctx.fillStyle = `rgba(255,90,30,${0.07 + Math.sin(t * 5) * 0.035})`;
    ctx.fillRect(0, 0, cw, ch);
    const by = ch - 214;
    ctx.fillStyle = "rgba(40,10,4,0.66)";
    ctx.fillRect(cw / 2 - 220, by - 22, 440, 34);
    text(ctx, "OUTSIDE THE COLLAPSE", cw / 2, by, 22, "#ff9a5c", "center", 700, 4);
  }
  if (w.fx.flash > 0.01) {
    ctx.globalAlpha = clamp(w.fx.flash, 0, 1) * 0.6;
    ctx.fillStyle = w.fx.flashColor;
    ctx.fillRect(0, 0, cw, ch);
    ctx.globalAlpha = 1;
  }
}

/** Points at rival bands and loose wire mods that are just off the screen. */
function drawEdgeMarkers(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number, cam: { x: number; y: number; scale: number }) {
  const px = w.anchorX(w.pSquad), py = w.anchorY(w.pSquad);
  const margin = 54;
  const draw = (wx: number, wy: number, color: string, size: number, urgent: boolean) => {
    const sx = cw / 2 + (wx - cam.x) * cam.scale;
    const sy = ch / 2 + (wy - cam.y) * cam.scale;
    if (sx > margin && sx < cw - margin && sy > margin && sy < ch - margin) return;
    const ang = Math.atan2(sy - ch / 2, sx - cw / 2);
    const rx = (cw / 2 - margin), ry = (ch / 2 - margin);
    const k = Math.min(rx / Math.abs(Math.cos(ang) || 1e-6), ry / Math.abs(Math.sin(ang) || 1e-6));
    const ex = cw / 2 + Math.cos(ang) * k, ey = ch / 2 + Math.sin(ang) * k;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.globalAlpha = urgent ? 0.55 + Math.sin(t * 8) * 0.3 : 0.42;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size, 0); ctx.lineTo(-size * 0.7, size * 0.62); ctx.lineTo(-size * 0.3, 0); ctx.lineTo(-size * 0.7, -size * 0.62);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  };
  for (const sq of w.squads) {
    if (sq.eliminated || sq.isPlayer) continue;
    const ax = w.anchorX(sq), ay = w.anchorY(sq);
    const d = Math.hypot(ax - px, ay - py);
    if (d > 1500) continue;
    draw(ax, ay, TEAM_COLORS[sq.color].main, d < 800 ? 13 : 10, d < 800);
  }
  for (const p of w.pickups) {
    if (p.kind === "mod") {
      if (Math.hypot(p.x - px, p.y - py) > 1100) continue;
      draw(p.x, p.y, MODS[p.mod].color, 9, false);
    } else if (p.kind === "surge") {
      draw(p.x, p.y, "#ffffff", 15, true);
    }
  }
}

function drawRoster(ctx: CanvasRenderingContext2D, w: World, t: number) {
  const sq = w.pSquad;
  const x = 18, y = 18, cwid = 186, chgt = 40, gap = 6;
  for (let i = 0; i < sq.bots.length; i++) {
    const b = sq.bots[i];
    const yy = y + i * (chgt + gap);
    const dead = !b.alive;
    panel(ctx, x, yy, cwid, chgt, dead ? 0.35 : 0.6, b.isPlayer ? "rgba(160,240,255,0.55)" : "rgba(110,190,230,0.25)");
    const col = TEAM_COLORS[0];
    // chip
    ctx.save();
    ctx.globalAlpha = dead ? 0.4 : 1;
    const im = img(b.slot === 0 ? "bot-lead-player" : (b.slot === HEAVY_SLOT ? "bot-heavy-player" : "bot-player"));
    if (im) ctx.drawImage(im, x + 6, yy + 5, 30, 30);
    ctx.restore();
    text(ctx, b.name, x + 42, yy + 17, 15, dead ? "#7d8fa0" : (b.isPlayer ? "#e9ffff" : "#bfe8ff"), "left", 700, 1);
    if (dead) {
      if (b.coreTimer > 0) {
        bar(ctx, x + 42, yy + 24, cwid - 52, 6, b.reboot, "#5affc0");
        text(ctx, `CORE ${Math.ceil(b.coreTimer)}s`, x + cwid - 8, yy + 17, 12, "#ff8a6a", "right", 700);
      } else {
        text(ctx, "LOST", x + cwid - 8, yy + 17, 12, "#5c6b7a", "right", 700);
      }
    } else {
      bar(ctx, x + 42, yy + 24, cwid - 52, 6, b.hp / b.maxHp, b.hp / b.maxHp > 0.35 ? "#5fe6ff" : "#ff5f5f");
      if (!b.isPlayer) {
        const rescuing = sq.bots.some((o) => !o.alive && o.coreTimer > 0 &&
          Math.hypot(o.x - b.x, o.y - b.y) < 400);
        if (rescuing) text(ctx, "REBOOTING", x + cwid - 8, yy + 17, 11, "#5affc0", "right", 700, 1);
        else if (b.target && b.target.alive) text(ctx, "ENGAGING", x + cwid - 8, yy + 17, 11, "#7fa8bd", "right", 700, 1);
      }
    }
  }
}

function drawTop(ctx: CanvasRenderingContext2D, w: World, cw: number, t: number) {
  const z = w.zone;
  panel(ctx, cw / 2 - 165, 12, 330, 54, 0.6);
  text(ctx, `${w.squadsAlive}`, cw / 2 - 96, 44, 30, "#e9ffff", "center", 700);
  text(ctx, "BANDS", cw / 2 - 96, 58, 10, "#6a8ba3", "center", 700, 2);
  text(ctx, `${w.botsAlive}`, cw / 2 - 30, 44, 30, "#bfe8ff", "center", 700);
  text(ctx, "BOTS", cw / 2 - 30, 58, 10, "#6a8ba3", "center", 700, 2);

  const label = z.stage < 0 ? "COLLAPSE IN" : (z.phase === 0 ? "CLOSING IN" : "CLOSING");
  const secs = Math.max(0, Math.ceil(z.t));
  const urgent = z.phase === 0 && secs <= 5;
  text(ctx, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`, cw / 2 + 88, 44, 30,
    z.phase === 1 ? "#ff9a5c" : (urgent ? (Math.sin(t * 12) > 0 ? "#ff5f5f" : "#ffd0a0") : "#ffd0a0"), "center", 700);
  text(ctx, label, cw / 2 + 88, 58, 10, "#6a8ba3", "center", 700, 2);

  // kills
  text(ctx, `KILLS ${w.pSquad.kills}`, cw - 20, 32, 16, "#8fb6d6", "right", 700, 2);
}

function drawBottom(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number) {
  const sq = w.pSquad;
  const bx = cw / 2 - 210, by = ch - 78, bw = 420;

  // wire energy
  panel(ctx, bx - 12, by - 14, bw + 24, 64, 0.6);
  const e = sq.energy / CFG.wireEnergyMax;
  const brown = sq.brownout > 0;
  text(ctx, "WIRE", bx, by + 2, 12, "#6a8ba3", "left", 700, 2);
  const ecol = brown ? "#ff5f5f" : sq.surge > 0 ? "#ffffff" : e > 0.3 ? "#5fe6ff" : "#ffb03c";
  bar(ctx, bx, by + 8, bw, 12, brown ? 1 - sq.brownout / CFG.brownoutTime : e, ecol, "rgba(255,255,255,0.08)");
  ctx.strokeStyle = "rgba(160,220,255,0.35)"; ctx.lineWidth = 1;
  ctx.strokeRect(bx, by + 8, bw, 12);
  if (brown) text(ctx, "REWINDING", bx + bw / 2, by + 18, 12, "#ffd0d0", "center", 700, 3);
  else if (sq.surge > 0) text(ctx, `SURGE ${sq.surge.toFixed(1)}s`, bx + bw / 2, by + 18, 12, "#0a1620", "center", 700, 3);

  // cinch charge
  const cc = sq.cinchCharge / CFG.cinchChargeMax;
  text(ctx, "CINCH", bx, by + 40, 12, "#6a8ba3", "left", 700, 2);
  bar(ctx, bx + 52, by + 30, bw - 52, 10, cc, cc >= 1 ? (Math.sin(t * 8) > 0 ? "#ffffff" : "#a7f4ff") : "#4e7f9c", "rgba(255,255,255,0.08)");
  if (cc >= 1) text(ctx, "SPACE", bx + bw + 4, by + 40, 13, "#a7f4ff", "left", 700, 1);

  // formation selector
  const fx0 = cw / 2 - 168;
  for (let i = 0; i < FORMATIONS.length; i++) {
    const f = FORMATIONS[i];
    const x = fx0 + i * 112;
    const on = sq.formation === i;
    panel(ctx, x, ch - 148, 104, 46, on ? 0.8 : 0.4, on ? "rgba(160,240,255,0.7)" : "rgba(110,190,230,0.18)");
    const ic = img(`form-${f.name.toLowerCase()}`);
    if (ic) { ctx.globalAlpha = on ? 1 : 0.45; ctx.drawImage(ic, x + 6, ch - 143, 36, 36); ctx.globalAlpha = 1; }
    text(ctx, f.name, x + 48, ch - 125, 16, on ? "#e9ffff" : "#7796a8", "left", 700, 1);
    text(ctx, `${i + 1}`, x + 96, ch - 133, 12, on ? "#a7f4ff" : "#5c7285", "right", 700);
    text(ctx, f.desc, x + 48, ch - 111, 11, on ? "#8fc8dd" : "#5c7285", "left", 600, 1);
  }

  // band radius readout
  const rr = (sq.radius - CFG.radiusMin) / (CFG.radiusMax * (1 + 0.3 * (sq.mods.long || 0)) - CFG.radiusMin);
  text(ctx, "SPAN", bx - 68, by + 2, 12, "#6a8ba3", "left", 700, 2);
  bar(ctx, bx - 68, by + 8, 46, 12, rr, "#9bf24d", "rgba(255,255,255,0.08)");

  // boost
  const bc = 1 - clamp(sq.boostCd / CFG.boostCd, 0, 1);
  text(ctx, "DASH", bx + bw + 24, by + 2, 12, "#6a8ba3", "left", 700, 2);
  bar(ctx, bx + bw + 24, by + 8, 46, 12, bc, bc >= 1 ? "#ffe066" : "#7a6a3c", "rgba(255,255,255,0.08)");
}

function drawMods(ctx: CanvasRenderingContext2D, w: World, ch: number) {
  const sq = w.pSquad;
  const keys = Object.keys(sq.mods).filter((k) => sq.mods[k] > 0);
  if (!keys.length) return;
  const x = 18, y = ch - 40 - Math.ceil(keys.length / 6) * 0;
  text(ctx, "WIRE MODS", x, ch - 62, 11, "#6a8ba3", "left", 700, 3);
  for (let i = 0; i < keys.length; i++) {
    const m = MODS.find((mm) => mm.key === keys[i])!;
    const xx = x + i * 38;
    const im = img(m.icon);
    if (im) ctx.drawImage(im, xx, ch - 54, 32, 32);
    if (sq.mods[m.key] > 1) text(ctx, `x${sq.mods[m.key]}`, xx + 30, ch - 26, 12, m.color, "right", 700);
  }
}

function drawFeed(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number) {
  for (let i = 0; i < w.feed.length; i++) {
    const f = w.feed[i];
    const a = clamp(Math.min(f.t * 4, (7 - f.t) * 1.2), 0, 1);
    ctx.globalAlpha = a;
    text(ctx, f.text, cw - 20, 62 + i * 22, 14, f.color, "right", 700, 1);
  }
  ctx.globalAlpha = 1;
}

function drawToasts(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number) {
  for (let i = 0; i < w.toasts.length; i++) {
    const to = w.toasts[i];
    const a = clamp(Math.min(to.t * 6, (2.9 - to.t) * 2.4), 0, 1);
    const yy = 138 + i * 48 - (1 - a) * 8;
    ctx.globalAlpha = a;
    const wdt = 320;
    panel(ctx, cw / 2 - wdt / 2, yy - 22, wdt, to.sub ? 40 : 30, 0.7, to.color + "77");
    if (to.icon) {
      const im = img(to.icon);
      if (im) ctx.drawImage(im, cw / 2 - wdt / 2 + 6, yy - 18, 30, 30);
    }
    text(ctx, to.text, cw / 2 + (to.icon ? 18 : 0), yy - 4, 18, to.color, "center", 700, 2);
    if (to.sub) text(ctx, to.sub, cw / 2 + (to.icon ? 18 : 0), yy + 12, 12, "#a8c5d8", "center", 600, 1);
    ctx.globalAlpha = 1;
  }
}

function drawDownState(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number) {
  ctx.fillStyle = `rgba(40,4,8,${0.30 + Math.sin(t * 4) * 0.05})`;
  ctx.fillRect(0, 0, cw, ch);
  text(ctx, "CORE EJECTED", cw / 2, ch / 2 - 96, 40, "#ff6a6a", "center", 700, 8);
  const secs = Math.max(0, w.player.coreTimer);
  text(ctx, `${secs.toFixed(1)}s`, cw / 2, ch / 2 - 56, 26, "#ffd0d0", "center", 700, 2);
  const alive = w.pSquad.bots.filter((b) => b.alive).length;
  text(ctx, alive > 0 ? "YOUR BAND IS COMING — KEEP MARKING TARGETS (RIGHT CLICK)" : "NO ONE LEFT TO REBOOT YOU",
    cw / 2, ch / 2 - 26, 15, "#c8d8e4", "center", 600, 2);
  if (w.player.reboot > 0) {
    const bw = 260;
    bar(ctx, cw / 2 - bw / 2, ch / 2 - 12, bw, 10, w.player.reboot, "#5affc0");
    text(ctx, "REBOOTING", cw / 2, ch / 2 + 18, 14, "#5affc0", "center", 700, 3);
  }
}

/* ------------------------------------------------------------------- maps */

function mapDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

function drawMapInto(ctx: CanvasRenderingContext2D, w: World, x: number, y: number, size: number, t: number, detailed: boolean) {
  const R = CFG.arenaRadius;
  const k = size / (R * 2);
  const toX = (wx: number) => x + (wx + R) * k;
  const toY = (wy: number) => y + (wy + R) * k;

  ctx.save();
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, TAU); ctx.clip();
  ctx.fillStyle = "rgba(4,9,18,0.86)";
  ctx.fillRect(x, y, size, size);

  if (detailed) {
    ctx.fillStyle = "rgba(110,160,190,0.16)";
    for (const p of w.pylons) {
      ctx.beginPath(); ctx.arc(toX(p.x), toY(p.y), Math.max(1, p.r * k), 0, TAU); ctx.fill();
    }
  }

  // zone
  const z = w.zone;
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.arc(toX(z.cx), toY(z.cy), Math.max(1, z.r * k), 0, TAU, true);
  ctx.fillStyle = "rgba(255,70,30,0.20)";
  ctx.fill("evenodd");
  ctx.strokeStyle = "rgba(255,120,60,0.9)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(toX(z.cx), toY(z.cy), Math.max(1, z.r * k), 0, TAU); ctx.stroke();
  if (z.phase === 0 && z.stage >= 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(toX(z.nextCx), toY(z.nextCy), Math.max(1, z.target * k), 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }

  // loot
  for (const p of w.pickups) {
    if (p.kind === "mod") mapDot(ctx, toX(p.x), toY(p.y), detailed ? 3.5 : 2.5, MODS[p.mod].color);
    else if (p.kind === "surge") {
      ctx.globalAlpha = 0.6 + Math.sin(t * 8) * 0.4;
      mapDot(ctx, toX(p.x), toY(p.y), detailed ? 6 : 4.5, "#ffffff");
      ctx.globalAlpha = 1;
    }
  }

  // rival bands: shown as a soft cluster blip
  for (const sq of w.squads) {
    if (sq.eliminated || sq.isPlayer) continue;
    const cx = toX(w.anchorX(sq)), cy = toY(w.anchorY(sq));
    const col = TEAM_COLORS[sq.color];
    const hot = sq.spin > 0.15 || sq.energy < CFG.wireEnergyMax * 0.6;
    ctx.globalAlpha = hot ? 0.55 + Math.sin(t * 7 + sq.id) * 0.3 : 0.42;
    mapDot(ctx, cx, cy, sq.elite ? (detailed ? 5.6 : 4.2) : (detailed ? 4.4 : 3.2), sq.elite ? "#7fffd8" : col.main);
    ctx.globalAlpha = 1;
    if (sq.elite) {
      ctx.strokeStyle = "#7fffd8"; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.arc(cx, cy, detailed ? 9 : 7, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (detailed) {
      ctx.globalAlpha = 0.7;
      ctx.font = `700 9px Rajdhani, sans-serif`;
      ctx.fillStyle = col.main;
      ctx.textAlign = "center";
      ctx.fillText(`${sq.alive}`, cx, cy - 6);
      ctx.textAlign = "left";
      ctx.globalAlpha = 1;
    }
  }

  // player band
  for (const b of w.pSquad.bots) {
    if (!b.alive) continue;
    mapDot(ctx, toX(b.x), toY(b.y), b.isPlayer ? (detailed ? 5 : 3.6) : (detailed ? 3.4 : 2.6), b.isPlayer ? "#ffffff" : "#5fe6ff");
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(140,210,240,0.5)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, TAU); ctx.stroke();
}

function drawMinimap(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number) {
  const size = 172;
  const x = cw - size - 18, y = ch - size - 18;
  drawMapInto(ctx, w, x, y, size, t, false);
  text(ctx, "TAB", x + size / 2, y - 6, 11, "#5f7f95", "center", 700, 3);
}

function drawFullMap(ctx: CanvasRenderingContext2D, w: World, cw: number, ch: number, t: number) {
  ctx.fillStyle = "rgba(3,6,12,0.72)";
  ctx.fillRect(0, 0, cw, ch);
  const size = Math.min(cw, ch) * 0.82;
  drawMapInto(ctx, w, cw / 2 - size / 2, ch / 2 - size / 2, size, t, true);
  text(ctx, "THE YARD", cw / 2, ch / 2 - size / 2 - 18, 22, "#a7f4ff", "center", 700, 8);
}

/* ---------------------------------------------------------------- reticle */

function drawReticle(ctx: CanvasRenderingContext2D, w: World, mouse: { x: number; y: number }, t: number) {
  const sq = w.pSquad;
  const x = mouse.x, y = mouse.y;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.6);
  ctx.strokeStyle = "rgba(160,240,255,0.85)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
    ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16);
  }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "rgba(230,255,255,0.9)";
  ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill();
}
