import { img } from "../core/assets";
import { Rng } from "../core/rng";
import { TAU } from "../core/math";

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; grow: number;
  rot: number; spin: number; drag: number; tex: string; color: string;
  fade: number; add: boolean;
  /* authored-system extras (all optional in practice, defaulted on spawn) */
  delay: number;
  ox: number; oy: number;
  size0: number; size1: number; sizeFn: ((t: number) => number) | null;
  op0: number; op1: number; opFn: ((t: number) => number) | null;
  lut: string[] | null;
  gx: number; gy: number; radial: number; vortex: number;
  turbA: number; turbS: number; windX: number; windY: number;
  stretch: number;
}

interface Anim {
  x: number; y: number; t: number; dur: number; frames: number;
  sheet: string; fw: number; size: number; rot: number; add: boolean; color: string | null;
}

interface Ring {
  x: number; y: number; t: number; dur: number; r0: number; r1: number;
  color: string; width: number;
}

interface Text {
  x: number; y: number; t: number; dur: number; s: string; color: string; size: number; vy: number;
}

interface Decal { x: number; y: number; rot: number; size: number; tex: string; life: number; max: number; }

const rng = new Rng(97);

export class Fx {
  parts: Particle[] = [];
  anims: Anim[] = [];
  rings: Ring[] = [];
  texts: Text[] = [];
  decals: Decal[] = [];
  shake = 0;
  shakeX = 0; shakeY = 0;
  flash = 0;
  flashColor = "#ffffff";
  chroma = 0;
  private maxParts = 1700;
  private clock = 0;

  clear() {
    this.parts.length = 0; this.anims.length = 0; this.rings.length = 0;
    this.texts.length = 0; this.decals.length = 0;
    this.shake = 0; this.flash = 0; this.chroma = 0;
  }

  shakeScale = 1;
  addShake(a: number) { this.shake = Math.min(28, this.shake + a * this.shakeScale); }
  addFlash(a: number, color = "#ffffff") { if (a > this.flash) { this.flash = a; this.flashColor = color; } }

  particle(p: Partial<Particle> & { x: number; y: number }) {
    this.spawn(p);
  }

  spawn(p: Partial<Particle> & { x: number; y: number }) {
    if (this.parts.length >= this.maxParts) this.parts.shift();
    this.parts.push({
      vx: 0, vy: 0, life: 0.6, max: 0.6, size: 6, grow: 0, rot: rng.angle(), spin: 0,
      drag: 2.4, tex: "p-spark", color: "#ffffff", fade: 1, add: true,
      delay: 0, ox: p.x, oy: p.y,
      size0: 0, size1: 0, sizeFn: null, op0: 1, op1: 0, opFn: null, lut: null,
      gx: 0, gy: 0, radial: 0, vortex: 0, turbA: 0, turbS: 0, windX: 0, windY: 0, stretch: 0,
      ...p,
    } as Particle);
  }

  anim(sheet: string, x: number, y: number, size: number, dur: number, frames: number, opts: Partial<Anim> = {}) {
    this.anims.push({ sheet, x, y, t: 0, dur, frames, fw: 0, size, rot: opts.rot ?? rng.angle(), add: opts.add ?? true, color: opts.color ?? null });
  }

  ring(x: number, y: number, r0: number, r1: number, dur: number, color: string, width = 4) {
    this.rings.push({ x, y, t: 0, dur, r0, r1, color, width });
  }

  text(x: number, y: number, s: string, color: string, size = 16, dur = 1.1) {
    this.texts.push({ x, y, t: 0, dur, s, color, size, vy: -34 });
  }

  decal(x: number, y: number, size: number, tex: string, life = 9) {
    if (this.decals.length > 160) this.decals.shift();
    this.decals.push({ x, y, rot: rng.angle(), size, tex, life, max: life });
  }

  /* ---- composite effects ---- */

  sparks(x: number, y: number, n: number, color: string, speed = 240, size = 5) {
    for (let i = 0; i < n; i++) {
      const a = rng.angle(), s = rng.range(speed * 0.3, speed);
      this.particle({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rng.range(0.18, 0.45), max: 0.45, size: rng.range(size * 0.5, size),
        color, tex: "p-spark", drag: 3.4, grow: -3,
      });
    }
  }

  impact(x: number, y: number, color: string) {
    this.sparks(x, y, 4, color, 190, 4.5);
    this.anim("fx-hit", x, y, 46, 0.24, 6, { color });
  }

  explode(x: number, y: number, color: string, scale = 1) {
    this.anim("fx-boom", x, y, 150 * scale, 0.52, 8);
    this.ring(x, y, 10 * scale, 118 * scale, 0.44, color, 5);
    this.sparks(x, y, 16, color, 380 * scale, 8);
    for (let i = 0; i < 7; i++) {
      const a = rng.angle(), s = rng.range(50, 190);
      this.particle({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rng.range(0.5, 1.1), max: 1.1,
        size: rng.range(12, 30) * scale, color: "#5a6a7d", tex: "p-smoke", drag: 1.6, grow: 26, add: false, fade: 0.55,
      });
    }
    for (let i = 0; i < 5; i++) {
      const a = rng.angle(), s = rng.range(120, 340);
      this.particle({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rng.range(0.4, 0.9), max: 0.9,
        size: rng.range(6, 11), color: "#cfd8e2", tex: "p-shard", drag: 1.9, spin: rng.range(-14, 14), add: false,
      });
    }
    this.decal(x, y, 74 * scale, "decal-scorch", 14);
  }

  wireCut(x: number, y: number, color: string) {
    this.sparks(x, y, 3, color, 300, 4);
    if (rng.chance(0.4)) this.particle({
      x, y, vx: rng.range(-30, 30), vy: rng.range(-30, 30), life: 0.3, max: 0.3,
      size: rng.range(14, 22), color, tex: "p-glow", drag: 4, grow: -18,
    });
  }

  update(dt: number) {
    this.clock += dt;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      if (p.gx || p.gy) { p.vx += p.gx * dt; p.vy += p.gy * dt; }
      if (p.radial) {
        const dx = p.x - p.ox, dy = p.y - p.oy;
        const l = Math.hypot(dx, dy) || 1;
        p.vx += (dx / l) * p.radial * dt;
        p.vy += (dy / l) * p.radial * dt;
      }
      if (p.vortex) {
        const dx = p.x - p.ox, dy = p.y - p.oy;
        const l = Math.hypot(dx, dy) || 1;
        p.vx += (-dy / l) * p.vortex * dt;
        p.vy += (dx / l) * p.vortex * dt;
      }
      if (p.turbA) {
        p.vx += Math.sin(p.y * p.turbS + this.clock * 2.1) * p.turbA * dt;
        p.vy += Math.cos(p.x * p.turbS - this.clock * 1.7) * p.turbA * dt;
      }
      if (p.windX || p.windY) { p.vx += p.windX * dt; p.vy += p.windY * dt; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = 1 - p.life / p.max;
      if (p.sizeFn) p.size = Math.max(0.4, p.size0 + (p.size1 - p.size0) * p.sizeFn(k));
      else p.size = Math.max(0.4, p.size + p.grow * dt);
      if (p.lut) p.color = p.lut[Math.min(p.lut.length - 1, (k * p.lut.length) | 0)];
      p.rot += p.spin * dt;
    }
    for (let i = this.anims.length - 1; i >= 0; i--) {
      this.anims[i].t += dt;
      if (this.anims[i].t >= this.anims[i].dur) this.anims.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].t += dt;
      if (this.rings[i].t >= this.rings[i].dur) this.rings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.t += dt; t.y += t.vy * dt; t.vy *= Math.exp(-2.2 * dt);
      if (t.t >= t.dur) this.texts.splice(i, 1);
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.decals[i].life -= dt;
      if (this.decals[i].life <= 0) this.decals.splice(i, 1);
    }
    this.shake *= Math.exp(-6.5 * dt);
    if (this.shake < 0.05) this.shake = 0;
    const a = rng.angle();
    this.shakeX = Math.cos(a) * this.shake;
    this.shakeY = Math.sin(a) * this.shake;
    this.flash *= Math.exp(-7 * dt);
    this.chroma *= Math.exp(-4 * dt);
  }

  drawWorld(ctx: CanvasRenderingContext2D, view: { x0: number; y0: number; x1: number; y1: number }) {
    // decals sit under everything else drawn by this pass
    ctx.globalCompositeOperation = "source-over";
    for (const d of this.decals) {
      const im = img(d.tex); if (!im) continue;
      const k = Math.min(1, d.life / 2.2);
      ctx.globalAlpha = 0.5 * k;
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot);
      ctx.drawImage(im, -d.size / 2, -d.size / 2, d.size, d.size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawFront(ctx: CanvasRenderingContext2D, view: { x0: number; y0: number; x1: number; y1: number }) {
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.parts) {
      if (p.delay > 0) continue;
      if (p.x < view.x0 || p.x > view.x1 || p.y < view.y0 || p.y > view.y1) continue;
      const im = img(p.tex); if (!im) continue;
      const k = 1 - p.life / p.max;
      const alpha = p.opFn ? p.op0 + (p.op1 - p.op0) * p.opFn(k) : (1 - k) * p.fade;
      if (alpha <= 0.004) continue;
      if (!p.add) ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.save();
      ctx.translate(p.x, p.y);
      const s = p.size;
      if (p.stretch > 0) {
        const sp = Math.hypot(p.vx, p.vy);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        const st = 1 + (p.stretch - 1) * Math.min(1, sp / 320);
        ctx.scale(Math.max(0.4, st), 1);
      } else if (p.rot) ctx.rotate(p.rot);
      if (p.color !== "#ffffff") {
        ctx.drawImage(tint(im, p.color), -s / 2, -s / 2, s, s);
      } else ctx.drawImage(im, -s / 2, -s / 2, s, s);
      ctx.restore();
      if (!p.add) ctx.globalCompositeOperation = "lighter";
    }
    ctx.globalCompositeOperation = "lighter";
    for (const a of this.anims) {
      const f = Math.min(a.frames - 1, Math.floor((a.t / a.dur) * a.frames));
      const im = img(`${a.sheet}-${f}`); if (!im) continue;
      ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.rot);
      const src = a.color ? tintSheet(im, a.color) : im;
      ctx.drawImage(src, -a.size / 2, -a.size / 2, a.size, a.size);
      ctx.restore();
    }
    for (const r of this.rings) {
      const k = r.t / r.dur;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2.2));
      ctx.globalAlpha = Math.max(0, 1 - k) * 0.95;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k * 0.7);
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  drawTexts(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = "center";
    for (const t of this.texts) {
      const k = t.t / t.dur;
      ctx.globalAlpha = Math.max(0, 1 - k * k);
      ctx.font = `700 ${t.size}px Rajdhani, Bahnschrift, sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(3,6,12,0.85)";
      ctx.strokeText(t.s, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.s, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }
}

/* ---- cached tinting so coloured particles stay cheap ---- */
const tintCache = new Map<string, HTMLCanvasElement>();
export function tint(im: HTMLImageElement, color: string): HTMLCanvasElement {
  const key = (im.src.slice(-24)) + color;
  let c = tintCache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = Math.max(1, im.width); c.height = Math.max(1, im.height);
  const g = c.getContext("2d")!;
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  tintCache.set(key, c);
  return c;
}
function tintSheet(im: HTMLImageElement, color: string) { return tint(im, color); }

/** Multiply-style recolour that keeps the sprite's internal shading. */
const shadeCache = new Map<string, HTMLCanvasElement>();
export function recolor(im: HTMLImageElement, color: string, amount = 1): HTMLCanvasElement {
  const key = (im.src.slice(-24)) + color + amount;
  let c = shadeCache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = Math.max(1, im.width); c.height = Math.max(1, im.height);
  const g = c.getContext("2d")!;
  g.drawImage(im, 0, 0);
  g.globalAlpha = amount;
  g.globalCompositeOperation = "multiply";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-in";
  g.drawImage(im, 0, 0);
  shadeCache.set(key, c);
  return c;
}
