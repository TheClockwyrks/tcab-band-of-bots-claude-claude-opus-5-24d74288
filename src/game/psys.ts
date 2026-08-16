/** Runtime for the particle systems authored with `particle-2d`.
 *  Each effect ships as a declarative system.json; this plays one back into the
 *  game's particle buffer, honouring emitter shapes, forces and per-particle curves. */
import { Fx } from "./fx";
import { Rng } from "../core/rng";
import { TAU } from "../core/math";

interface Curve { interp: string; from: number; to: number }
interface Stop { color: string; at: number }
interface Forces {
  gravity?: number; gravityDir?: number[]; drag?: number; radial?: number;
  vortex?: number; turbulence?: { amplitude: number; scale: number }; wind?: number[];
}
interface EmitterSpec {
  name: string;
  shape: string;
  position: number[];
  extent: { radius: number; size: number[] };
  emission: { mode: string; count?: number; atMs?: number; rate?: number };
  lifetimeMs: number;
  lifetimeSpread: number;
  speed: number;
  speedSpread: number;
  direction: number[];
  coneAngle: number;
  seed?: number;
  forces: Forces;
  particle: {
    sizeCurve?: Curve; opacityCurve?: Curve; colorGradient?: Stop[];
    rotation?: number; stretch?: number; sprite?: string;
  };
}
interface SystemSpec {
  field: { width: number; height: number };
  durationMs: number;
  emitters: EmitterSpec[];
  forces: Forces;
}

const specs = import.meta.glob("../assets/fx/*.json", { eager: true, import: "default" }) as Record<string, SystemSpec>;
const systems: Record<string, SystemSpec> = {};
for (const [path, spec] of Object.entries(specs)) {
  systems[path.slice(path.lastIndexOf("/") + 1).replace(".json", "")] = spec;
}

const SPRITES: Record<string, string> = {
  glow: "p-glow", spark: "p-spark", smoke: "p-smoke", shard: "p-shard",
};

const INTERP: Record<string, (t: number) => number> = {
  constant: () => 0,
  linear: (t) => t,
  "ease-in": (t) => t * t,
  "ease-out": (t) => 1 - (1 - t) * (1 - t),
  "ease-in-out": (t) => t * t * (3 - 2 * t),
  bezier: (t) => t * t * (3 - 2 * t),
};

const rng = new Rng(20260816);

/* ---- colour LUTs, built once per gradient so tinting stays cache-friendly ---- */
const LUT_STEPS: number = 6;
const lutCache = new Map<string, string[]>();

function lutFor(stops: Stop[] | undefined, tint: string | null): string[] {
  const key = (stops ? stops.map((s) => s.color).join("|") : "w") + (tint || "");
  let lut = lutCache.get(key);
  if (lut) return lut;
  const cols = stops && stops.length ? stops.map((s) => s.color) : ["#ffffff"];
  const rgb = cols.map(parseHex);
  const tintRgb = tint ? parseHex(tint) : null;
  lut = [];
  for (let i = 0; i < LUT_STEPS; i++) {
    const t = LUT_STEPS === 1 ? 0 : i / (LUT_STEPS - 1);
    const f = t * (rgb.length - 1);
    const i0 = Math.min(rgb.length - 1, Math.floor(f));
    const i1 = Math.min(rgb.length - 1, i0 + 1);
    const k = f - i0;
    let r = rgb[i0][0] + (rgb[i1][0] - rgb[i0][0]) * k;
    let g = rgb[i0][1] + (rgb[i1][1] - rgb[i0][1]) * k;
    let b = rgb[i0][2] + (rgb[i1][2] - rgb[i0][2]) * k;
    if (tintRgb) {
      // keep the authored luminance, take the team hue
      const lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
      r = tintRgb[0] * lum + (r - lum * 255) * 0.35 + lum * 40;
      g = tintRgb[1] * lum + (g - lum * 255) * 0.35 + lum * 40;
      b = tintRgb[2] * lum + (b - lum * 255) * 0.35 + lum * 40;
    }
    lut.push(`#${hex2(r)}${hex2(g)}${hex2(b)}`);
  }
  lutCache.set(key, lut);
  return lut;
}

function parseHex(c: string): [number, number, number] {
  const v = c.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
const hex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");

export interface PlayOpts { scale?: number; tint?: string | null; budget?: number; }

/** Emit one instance of an authored effect at a world position. */
export function play(fx: Fx, name: string, x: number, y: number, opts: PlayOpts = {}) {
  const sys = systems[name];
  if (!sys) return;
  const scale = opts.scale ?? 1;
  const tint = opts.tint ?? null;
  const budget = opts.budget ?? 1;
  const cx = sys.field.width / 2, cy = sys.field.height / 2;

  for (const em of sys.emitters) {
    const p = em.particle || {};
    const f: Forces = { ...(sys.forces || {}), ...(em.forces || {}) };
    const lut = lutFor(p.colorGradient, tint);
    const sizeC = p.sizeCurve || { interp: "linear", from: 8, to: 8 };
    const opC = p.opacityCurve || { interp: "linear", from: 1, to: 0 };
    const sizeFn = INTERP[sizeC.interp] || INTERP.linear;
    const opFn = INTERP[opC.interp] || INTERP.linear;
    const tex = SPRITES[p.sprite || "glow"] || "p-glow";

    const ex = (em.position[0] - cx) * scale;
    const ey = (em.position[1] - cy) * scale;
    const baseDir = Math.atan2(em.direction[1], em.direction[0]);
    const cone = ((em.coneAngle ?? 360) * Math.PI) / 180;

    let count = em.emission.mode === "burst"
      ? (em.emission.count ?? 1)
      : Math.round(((em.emission.rate ?? 20) * sys.durationMs) / 1000);
    count = Math.max(1, Math.round(count * budget));
    const delay = (em.emission.atMs ?? 0) / 1000;

    const gDir = f.gravityDir && f.gravityDir.length >= 2 ? f.gravityDir : [0, 1];
    const gLen = Math.hypot(gDir[0], gDir[1]) || 1;
    const gx = (f.gravity ?? 0) * (gDir[0] / gLen) * scale;
    const gy = (f.gravity ?? 0) * (gDir[1] / gLen) * scale;

    for (let i = 0; i < count; i++) {
      // spawn offset by emitter shape
      let sx = 0, sy = 0;
      if (em.shape === "disc" || em.shape === "sphere") {
        const a = rng.angle(), r = Math.sqrt(rng.next()) * (em.extent.radius || 1);
        sx = Math.cos(a) * r; sy = Math.sin(a) * r;
      } else if (em.shape === "box") {
        sx = (rng.next() - 0.5) * (em.extent.size[0] || 1);
        sy = (rng.next() - 0.5) * (em.extent.size[1] || 1);
      } else if (em.shape === "edge") {
        sx = (rng.next() - 0.5) * (em.extent.size[0] || 1);
        sy = 0;
      }
      sx *= scale; sy *= scale;

      const ang = baseDir + (rng.next() - 0.5) * cone;
      const spd = (em.speed + (rng.next() - 0.5) * 2 * (em.speedSpread || 0)) * scale;
      const life = Math.max(0.05, (em.lifetimeMs + (rng.next() - 0.5) * 2 * (em.lifetimeSpread || 0)) / 1000);

      fx.spawn({
        x: x + ex + sx, y: y + ey + sy,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life, max: life, delay,
        ox: x + ex, oy: y + ey,
        size: sizeC.from * scale,
        size0: sizeC.from * scale, size1: sizeC.to * scale, sizeFn,
        op0: opC.from, op1: opC.to, opFn,
        lut, tex,
        drag: f.drag ?? 0,
        gx, gy,
        radial: (f.radial ?? 0) * scale,
        vortex: f.vortex ?? 0,
        turbA: (f.turbulence?.amplitude ?? 0) * scale,
        turbS: f.turbulence?.scale ?? 0,
        windX: (f.wind?.[0] ?? 0) * scale,
        windY: (f.wind?.[1] ?? 0) * scale,
        spin: ((p.rotation ?? 0) * Math.PI) / 180,
        rot: rng.angle(),
        stretch: p.stretch ?? 0,
      });
    }
  }
}

export function hasSystem(name: string) { return !!systems[name]; }
