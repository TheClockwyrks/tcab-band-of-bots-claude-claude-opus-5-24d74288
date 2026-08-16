import { img } from "../core/assets";
import { TAU, clamp } from "../core/math";
import { CFG, FORMATIONS, MODS, TEAM_COLORS } from "./config";
import { Bot, Squad } from "./entities";
import { World } from "./world";
import { recolor } from "./fx";

export interface Camera { x: number; y: number; scale: number; }

let groundPattern: CanvasPattern | null = null;

export function drawWorld(ctx: CanvasRenderingContext2D, w: World, cam: Camera, cw: number, ch: number, t: number) {
  const s = cam.scale;
  const cx = cam.x + w.fx.shakeX / s, cy = cam.y + w.fx.shakeY / s;
  ctx.setTransform(s, 0, 0, s, cw / 2 - cx * s, ch / 2 - cy * s);

  const halfW = cw / 2 / s, halfH = ch / 2 / s;
  const view = { x0: cx - halfW - 90, y0: cy - halfH - 90, x1: cx + halfW + 90, y1: cy + halfH + 90 };

  drawGround(ctx, view, t);
  drawArena(ctx, view, t);
  w.fx.drawWorld(ctx, view);
  drawPylons(ctx, w, view);
  drawPickups(ctx, w, view, t);
  drawZone(ctx, w, view, t);
  drawCores(ctx, w, view, t);
  drawWires(ctx, w, view, t);
  drawBots(ctx, w, view, t);
  drawBullets(ctx, w, view);
  w.fx.drawFront(ctx, view);
  drawMarker(ctx, w, t);
  w.fx.drawTexts(ctx);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function drawGround(ctx: CanvasRenderingContext2D, view: any, t: number) {
  const tile = img("ground-plate");
  if (tile && !groundPattern) groundPattern = ctx.createPattern(tile, "repeat");
  ctx.fillStyle = "#070b14";
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  if (groundPattern) {
    ctx.fillStyle = groundPattern;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    ctx.globalAlpha = 1;
  }
}

function drawArena(ctx: CanvasRenderingContext2D, view: any, t: number) {
  const R = CFG.arenaRadius;
  ctx.save();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(90,150,190,0.28)";
  ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(150,220,255,0.5)";
  ctx.setLineDash([26, 22]);
  ctx.lineDashOffset = -t * 22;
  ctx.beginPath(); ctx.arc(0, 0, R - 8, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPylons(ctx: CanvasRenderingContext2D, w: World, view: any) {
  for (const p of w.pylons) {
    if (p.x + p.r < view.x0 || p.x - p.r > view.x1 || p.y + p.r < view.y0 || p.y - p.r > view.y1) continue;
    const im = img(`pylon-${p.kind}`);
    if (!im) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.ang);
    const s = p.r * 2.35;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#02040a";
    ctx.beginPath(); ctx.ellipse(6, 8, p.r * 1.05, p.r * 0.95, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.drawImage(im, -s / 2, -s / 2, s, s);
    ctx.restore();
  }
}

function drawZone(ctx: CanvasRenderingContext2D, w: World, view: any, t: number) {
  const z = w.zone;
  if (z.stage < 0 && z.r >= CFG.arenaRadius) return;
  ctx.save();
  // hazard outside the ring
  ctx.beginPath();
  ctx.rect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ctx.arc(z.cx, z.cy, Math.max(1, z.r), 0, TAU, true);
  ctx.fillStyle = "rgba(255,68,40,0.13)";
  ctx.fill("evenodd");
  ctx.beginPath();
  ctx.rect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ctx.arc(z.cx, z.cy, Math.max(1, z.r), 0, TAU, true);
  ctx.clip("evenodd");
  ctx.globalAlpha = 0.18 + Math.sin(t * 3) * 0.04;
  ctx.strokeStyle = "#ff6a30";
  ctx.lineWidth = 6;
  const step = 90;
  const off = (t * 34) % step;
  ctx.beginPath();
  for (let x = view.x0 - step + off; x < view.x1 + (view.y1 - view.y0); x += step) {
    ctx.moveTo(x, view.y0); ctx.lineTo(x - (view.y1 - view.y0), view.y1);
  }
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(255,120,60,0.95)";
  ctx.shadowColor = "#ff7a3c"; ctx.shadowBlur = 26;
  ctx.beginPath(); ctx.arc(z.cx, z.cy, Math.max(1, z.r), 0, TAU); ctx.stroke();
  ctx.shadowBlur = 0;
  if (z.phase === 0 && z.stage >= 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 16]);
    ctx.lineDashOffset = t * 26;
    ctx.beginPath(); ctx.arc(z.nextCx, z.nextCy, Math.max(1, z.target), 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawPickups(ctx: CanvasRenderingContext2D, w: World, view: any, t: number) {
  for (const p of w.pickups) {
    if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
    const bob = Math.sin(t * 3 + p.t * 2) * 4;
    const fading = p.life < 5 ? (Math.sin(t * 14) * 0.5 + 0.5) : 1;
    ctx.globalAlpha = fading;
    if (p.kind === "cell") {
      const im = img("pickup-cell");
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.25 * fading;
      const g = img("p-glow");
      if (g) ctx.drawImage(g, p.x - 32, p.y - 32 + bob, 64, 64);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = fading;
      if (im) ctx.drawImage(im, p.x - 16, p.y - 16 + bob, 32, 32);
    } else {
      const m = MODS[p.mod];
      const im = img(m.icon);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (0.35 + Math.sin(t * 4 + p.t) * 0.12) * fading;
      const g = img("p-glow");
      if (g) ctx.drawImage(g, p.x - 52, p.y - 52 + bob, 104, 104);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = fading;
      if (im) ctx.drawImage(im, p.x - 21, p.y - 21 + bob, 42, 42);
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.rotate(t * 0.8);
      ctx.strokeStyle = m.color; ctx.lineWidth = 2; ctx.globalAlpha = 0.75 * fading;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        ctx.moveTo(Math.cos(a) * 27, Math.sin(a) * 27);
        ctx.lineTo(Math.cos(a + 0.5) * 27, Math.sin(a + 0.5) * 27);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}

function drawCores(ctx: CanvasRenderingContext2D, w: World, view: any, t: number) {
  for (const b of w.bots) {
    if (b.alive || b.coreTimer <= 0) continue;
    if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
    const col = TEAM_COLORS[b.squad.color];
    const pulse = 0.6 + Math.sin(t * 6 + b.id) * 0.25;
    ctx.globalCompositeOperation = "lighter";
    const g = img("p-glow");
    if (g) { ctx.globalAlpha = 0.35 * pulse; ctx.drawImage(recolor(g, col.main), b.x - 46, b.y - 46, 92, 92); }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const f = Math.floor((t * 10 + b.id) % 8);
    const im = img(`core-${f}`);
    if (im) {
      ctx.save(); ctx.translate(b.x, b.y);
      ctx.drawImage(recolor(im, col.main), -19, -19, 38, 38);
      ctx.restore();
    }
    // reboot progress
    if (b.reboot > 0) {
      ctx.strokeStyle = col.glow; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(b.x, b.y, 27, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(b.reboot, 0, 1)); ctx.stroke();
    }
    // expiry ring
    ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, 33, -Math.PI / 2, -Math.PI / 2 + TAU * (b.coreTimer / CFG.coreLife)); ctx.stroke();
  }
}

/* ------------------------------------------------------------------ wires */

function drawWires(ctx: CanvasRenderingContext2D, w: World, view: any, t: number) {
  for (const sq of w.squads) {
    if (sq.eliminated) continue;
    const ax = w.anchorX(sq), ay = w.anchorY(sq);
    const reach = sq.radius * 3 + 320;
    if (ax + reach < view.x0 || ax - reach > view.x1 || ay + reach < view.y0 || ay - reach > view.y1) continue;
    const segs = w.wireSegs(sq);
    if (!segs.length) continue;
    const col = TEAM_COLORS[sq.color];
    const live = w.wireLive(sq);
    const energy = sq.energy / CFG.wireEnergyMax;
    const alpha = live ? 0.42 + energy * 0.58 : 0.16;
    const power = live ? 1 : 0.3;

    ctx.lineCap = "round";
    for (let pass = 0; pass < 3; pass++) {
      ctx.globalCompositeOperation = pass === 0 ? "lighter" : "lighter";
      for (let i = 0; i < segs.length; i++) {
        const [a, b] = segs[i];
        const hot = sq.wireHot[i % 4];
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len, py = dx / len;
        const sag = Math.sin(t * 2.6 + i * 1.7 + sq.id) * Math.min(16, len * 0.045);
        const c1x = mx + px * sag, c1y = my + py * sag;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(c1x, c1y, b.x, b.y);
        if (pass === 0) {
          ctx.strokeStyle = col.dark;
          ctx.globalAlpha = 0.5 * alpha * power;
          ctx.lineWidth = 20 + hot * 12;
        } else if (pass === 1) {
          ctx.strokeStyle = col.main;
          ctx.globalAlpha = 0.75 * alpha;
          ctx.lineWidth = (7 + hot * 5) * power;
        } else {
          ctx.strokeStyle = hot > 0.3 ? "#ffffff" : col.glow;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = (2.4 + hot * 3) * power;
        }
        ctx.stroke();
      }
    }
    // travelling charge pulses
    if (live) {
      ctx.globalCompositeOperation = "lighter";
      const g = img("p-glow");
      if (g) {
        const tinted = recolor(g, col.glow);
        for (let i = 0; i < segs.length; i++) {
          const [a, b] = segs[i];
          const k = ((t * 0.55 + i * 0.31 + sq.id * 0.13) % 1);
          const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
          ctx.globalAlpha = 0.5 * energy;
          ctx.drawImage(tinted, x - 15, y - 15, 30, 30);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}

/* ------------------------------------------------------------------- bots */

function drawBots(ctx: CanvasRenderingContext2D, w: World, view: any, t: number) {
  for (const b of w.bots) {
    if (!b.alive) continue;
    if (b.x < view.x0 - 40 || b.x > view.x1 + 40 || b.y < view.y0 - 40 || b.y > view.y1 + 40) continue;
    const sq = b.squad;
    const col = TEAM_COLORS[sq.color];
    const lead = b.slot === 0;
    const key = lead ? `bot-lead-${col.key}` : `bot-${col.key}`;
    const im = img(key) || img("bot-lead-player");
    if (!im) continue;
    const size = (lead ? 46 : 40) * (1 + (b.spawnT > 0 ? (1 - b.spawnT / 0.8) * 0 + b.spawnT * 0.4 : 0));

    ctx.save();
    // shadow
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = "#02040a";
    ctx.beginPath(); ctx.ellipse(b.x + 4, b.y + 7, 15, 12, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;

    ctx.translate(b.x, b.y);
    ctx.rotate(b.ang + Math.PI / 2);
    const bob = Math.sin(b.wobble * 2) * 0.9;
    ctx.drawImage(im, -size / 2, -size / 2 + bob, size, size);
    ctx.restore();

    // muzzle flash
    if (b.muzzle > 0.05) {
      const g = img("p-glow");
      if (g) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = b.muzzle * 0.8;
        const s = 34 * b.muzzle;
        ctx.drawImage(recolor(g, col.glow), b.x + Math.cos(b.ang) * 20 - s / 2, b.y + Math.sin(b.ang) * 20 - s / 2, s, s);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
    }
    // hit flash
    if (b.hitFlash > 0.02) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(0.85, b.hitFlash);
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.ang + Math.PI / 2);
      ctx.drawImage(recolor(im, "#ffffff"), -size / 2, -size / 2, size, size);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    // player + ally rings
    if (sq.isPlayer) {
      ctx.strokeStyle = b.isPlayer ? "#e9ffff" : col.main;
      ctx.globalAlpha = b.isPlayer ? 0.85 : 0.5;
      ctx.lineWidth = b.isPlayer ? 2.4 : 1.6;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.isPlayer ? 27 : 24, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      if (b.isPlayer) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(t * 1.4);
        ctx.strokeStyle = "#e9ffff"; ctx.globalAlpha = 0.55; ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a0 = (i / 3) * TAU;
          ctx.moveTo(Math.cos(a0) * 31, Math.sin(a0) * 31);
          ctx.arc(0, 0, 31, a0, a0 + 0.42);
        }
        ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }
    // hp bar for damaged bots
    if (b.hp < b.maxHp - 0.5) {
      const wdt = 34, hgt = 4;
      const frac = clamp(b.hp / b.maxHp, 0, 1);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(b.x - wdt / 2 - 1, b.y - 33, wdt + 2, hgt + 2);
      ctx.fillStyle = sq.isPlayer ? "#5affc0" : (frac > 0.4 ? col.main : "#ff5f5f");
      ctx.fillRect(b.x - wdt / 2, b.y - 32, wdt * frac, hgt);
    }
    // marked target
    if (w.pSquad.markTarget === b) {
      ctx.strokeStyle = "#ffe066"; ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.5 + Math.sin(t * 9) * 0.3;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(-t * 2.2);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30);
        ctx.lineTo(Math.cos(a) * 40, Math.sin(a) * 40);
      }
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

function drawBullets(ctx: CanvasRenderingContext2D, w: World, view: any) {
  const im = img("bullet");
  ctx.globalCompositeOperation = "lighter";
  for (const b of w.bullets) {
    if (!b.active) continue;
    if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 || b.y > view.y1) continue;
    const col = TEAM_COLORS[b.hue];
    const a = Math.atan2(b.vy, b.vx);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(a);
    if (im) ctx.drawImage(recolor(im, col.glow), -19, -6, 38, 12);
    ctx.restore();
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawMarker(ctx: CanvasRenderingContext2D, w: World, t: number) {
  const sq = w.pSquad;
  if (sq.markT <= 0) return;
  const a = clamp(sq.markT / 2, 0, 1);
  ctx.globalAlpha = a * 0.85;
  ctx.strokeStyle = "#ffe066";
  ctx.lineWidth = 2.5;
  const r = 22 + Math.sin(t * 5) * 4;
  ctx.beginPath(); ctx.arc(sq.markX, sq.markY, r, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sq.markX - r - 8, sq.markY); ctx.lineTo(sq.markX - r + 4, sq.markY);
  ctx.moveTo(sq.markX + r - 4, sq.markY); ctx.lineTo(sq.markX + r + 8, sq.markY);
  ctx.moveTo(sq.markX, sq.markY - r - 8); ctx.lineTo(sq.markX, sq.markY - r + 4);
  ctx.moveTo(sq.markX, sq.markY + r - 4); ctx.lineTo(sq.markX, sq.markY + r + 8);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
