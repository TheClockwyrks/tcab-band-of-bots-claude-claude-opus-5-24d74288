import { CFG, FORMATIONS, FormationId, MODS, SQUAD_NAMES, PRIME_NAMES, ALLY_NAMES, DIFFICULTIES, HEAVY_SLOT, HEAVY_HP, HEAVY_SPEED } from "./config";
import { Bot, Bullet, GroundDecal, Pickup, Pylon, Squad, makeBot } from "./entities";
import { Rng } from "../core/rng";
import { TAU, clamp, approach, angleLerp, segPointInfo, segIntersect, pointInPoly, dist2 } from "../core/math";
import { Fx } from "./fx";
import * as psys from "./psys";
import { audio } from "../core/audio";

export interface PlayerCmd {
  mx: number; my: number;          // movement axis (-1..1)
  aimX: number; aimY: number;      // world-space cursor
  spin: boolean;
  boost: boolean;
  cinch: boolean;
  mark: boolean;
  formation: FormationId | -1;
  radiusDelta: number;             // world units this frame
}

export interface FeedEvent { text: string; color: string; t: number; icon?: string }

const AI_ROAM = 0, AI_HUNT = 1, AI_ZONE = 2, AI_RETREAT = 3, AI_RESCUE = 4, AI_LOOT = 5;

class Grid {
  cell: number;
  map = new Map<number, Bot[]>();
  constructor(cell: number) { this.cell = cell; }
  clear() { this.map.clear(); }
  key(cx: number, cy: number) { return cx * 73856093 ^ cy * 19349663; }
  insert(b: Bot) {
    const cx = Math.floor(b.x / this.cell), cy = Math.floor(b.y / this.cell);
    const k = this.key(cx, cy);
    let a = this.map.get(k);
    if (!a) { a = []; this.map.set(k, a); }
    a.push(b);
  }
  query(x0: number, y0: number, x1: number, y1: number, out: Bot[]) {
    out.length = 0;
    const cx0 = Math.floor(x0 / this.cell), cy0 = Math.floor(y0 / this.cell);
    const cx1 = Math.floor(x1 / this.cell), cy1 = Math.floor(y1 / this.cell);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const a = this.map.get(this.key(cx, cy));
      if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
    }
    return out;
  }
}

export class World {
  rng: Rng;
  fx = new Fx();
  squads: Squad[] = [];
  bots: Bot[] = [];
  player!: Bot;
  pSquad!: Squad;
  bullets: Bullet[] = [];
  pickups: Pickup[] = [];
  pylons: Pylon[] = [];
  ground: GroundDecal[] = [];
  grid = new Grid(180);
  time = 0;
  over = false;
  won = false;
  placement = 0;
  feed: FeedEvent[] = [];
  toasts: { text: string; sub: string; t: number; color: string; icon?: string }[] = [];
  difficulty = 1;
  threat = 0;
  botsAlive = 0;
  squadsAlive = 0;
  rebootWarn = 0;
  killsThisRun = 0;
  combo = 0;
  comboT = 0;
  bestCombo = 0;
  firstBlood = false;
  layout = 0;
  hitStop = 0;
  surgeT = CFG.surgeFirst;
  surgeActive = false;
  intro = CFG.introTime;
  private tipsFired = new Set<string>();
  dmgStat: Record<string, number> = { wire: 0, bullet: 0, lod: 0, cinch: 0, zone: 0 };

  zone = { cx: 0, cy: 0, r: CFG.arenaRadius, target: CFG.arenaRadius, prev: CFG.arenaRadius, stage: -1, phase: 0, t: CFG.zonePrep, dps: 0, nextCx: 0, nextCy: 0 };

  private scratch: Bot[] = [];
  private claimed = new Set<Pickup>();
  private lastCinchTime = -99;
  private lowEnergyWarn = 0;
  private primeSeen = new Set<number>();

  constructor(seed: number, difficulty: number) {
    this.rng = new Rng(seed);
    this.difficulty = difficulty;
    this.build();
  }

  /* ------------------------------------------------------------------ setup */

  private build() {
    const R = CFG.arenaRadius;
    this.layout = this.rng.int(0, 2);
    const add = (x: number, y: number, r: number) => {
      if (x * x + y * y > (R - 180) * (R - 180)) return;
      this.pylons.push({ x, y, r, kind: this.rng.int(0, 2), ang: this.rng.angle() });
    };
    if (this.layout === 0) {
      // SCATTERFIELD: loose debris everywhere
      for (let i = 0; i < 140; i++) {
        const a = this.rng.angle();
        const d = Math.sqrt(this.rng.next()) * (R - 220);
        add(Math.cos(a) * d, Math.sin(a) * d, this.rng.range(34, 78));
      }
    } else if (this.layout === 1) {
      // RACKS: long avenues of stacked cover, good for lance charges
      const step = 620;
      for (let gx = -5; gx <= 5; gx++) {
        for (let gy = -5; gy <= 5; gy++) {
          if ((gx + gy) % 2 === 0) continue;
          const bx = gx * step + this.rng.range(-70, 70);
          const by = gy * step + this.rng.range(-70, 70);
          const n = this.rng.int(2, 4);
          const ang = this.rng.chance(0.5) ? 0 : Math.PI / 2;
          for (let k = 0; k < n; k++) {
            add(bx + Math.cos(ang) * k * 130, by + Math.sin(ang) * k * 130, this.rng.range(40, 62));
          }
        }
      }
    } else {
      // COMPOUNDS: tight clumps with wide open killing floor between
      for (let c = 0; c < 22; c++) {
        const a = this.rng.angle();
        const d = Math.sqrt(this.rng.range(0.06, 1)) * (R - 460);
        const cx = Math.cos(a) * d, cy = Math.sin(a) * d;
        const n = this.rng.int(4, 8);
        const rad = this.rng.range(150, 280);
        for (let k = 0; k < n; k++) {
          const t = (k / n) * TAU + this.rng.range(-0.2, 0.2);
          add(cx + Math.cos(t) * rad, cy + Math.sin(t) * rad, this.rng.range(44, 74));
        }
      }
    }
    // Painted ground: pads, chevrons, stains — the yard has been used before.
    const decalTex = ["decal-pad", "decal-chevron", "decal-stain", "decal-grate"];
    for (let i = 0; i < 54; i++) {
      const a = this.rng.angle();
      const d = Math.sqrt(this.rng.next()) * (R - 240);
      const tex = decalTex[this.rng.int(0, decalTex.length - 1)];
      this.ground.push({
        x: Math.cos(a) * d, y: Math.sin(a) * d,
        rot: tex === "decal-pad" ? this.rng.angle() : this.rng.int(0, 3) * Math.PI / 2,
        size: tex === "decal-stain" ? this.rng.range(180, 420) : this.rng.range(260, 520),
        tex, alpha: this.rng.range(0.28, 0.52),
      });
    }

    // A ring of taller monoliths near the middle so the endgame has cover.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.3;
      this.pylons.push({ x: Math.cos(a) * 420, y: Math.sin(a) * 420, r: 62, kind: 2, ang: a });
    }

    // Spread the 32 drop points out with best-candidate sampling so nobody
    // starts inside a rival's loop.
    const spots: { x: number; y: number }[] = [];
    for (let i = 0; i < CFG.squads; i++) {
      let bx = 0, by = 0, bestD = -1;
      for (let k = 0; k < 40; k++) {
        const a = this.rng.angle();
        const d = Math.sqrt(this.rng.range(0.04, 1)) * (R - 260);
        const x = Math.cos(a) * d, y = Math.sin(a) * d;
        let nearest = Infinity;
        for (const s2 of spots) nearest = Math.min(nearest, dist2(x, y, s2.x, s2.y));
        if (nearest > bestD) { bestD = nearest; bx = x; by = y; }
      }
      spots.push({ x: bx, y: by });
    }

    for (let s = 0; s < CFG.squads; s++) {
      const cx = spots[s].x, cy = spots[s].y;
      const a = Math.atan2(-cy, -cx);
      const sq: Squad = {
        id: s, name: s === 0 ? "ARCWIRE" : SQUAD_NAMES[s % SQUAD_NAMES.length],
        color: s === 0 ? 0 : 1 + (s % 5),
        bots: [], isPlayer: s === 0, alive: CFG.squadSize, eliminated: false, placement: 0, kills: 0, tier: 0, elite: false,
        formation: 0, radius: CFG.radiusDefault, aimAng: a + Math.PI, energy: CFG.wireEnergyMax,
        energyDelay: 0, brownout: 0, spin: 0, spinPhase: this.rng.angle(),
        cinchState: 0, cinchT: 0, cinchCharge: s === 0 ? 0 : 40, cinchScale: 1,
        boost: 0, boostCd: 0, mods: {}, markX: 0, markY: 0, markT: 0, markTarget: null, surge: 0,
        ring: [], segs: [], wireHot: [0, 0, 0, 0],
        ai: {
          state: AI_ROAM, think: this.rng.range(0, 1.2), targetSquad: null,
          wanderX: cx, wanderY: cy, aggression: this.rng.range(0.7, 1.35),
          style: this.rng.next() < 0.45 ? 0 : this.rng.next() < 0.55 ? 1 : 2, spinWant: 0,
        },
      };
      for (let i = 0; i < CFG.squadSize; i++) {
        const ba = a + Math.PI + (i / CFG.squadSize) * TAU;
        const name = s === 0 ? (i === 0 ? "YOU" : ALLY_NAMES[i - 1]) : `${sq.name}-${i + 1}`;
        const b = makeBot(this.bots.length, sq, i, name, cx + Math.cos(ba) * 90, cy + Math.sin(ba) * 90);
        b.isPlayer = s === 0 && i === 0;
        if (i === HEAVY_SLOT) { b.maxHp = Math.round(CFG.botHp * HEAVY_HP); b.hp = b.maxHp; }
        b.dropDelay = s === 0 ? 0.5 + i * 0.22 : this.rng.range(0.1, 1.5);
        sq.bots.push(b);
        this.bots.push(b);
      }
      this.squads.push(sq);
    }
    // Wire mods scattered across the yard: the opening minute is a looting race.
    for (let i = 0; i < 15; i++) {
      const a = this.rng.angle();
      const d = Math.sqrt(this.rng.range(0.05, 1)) * (R - 420);
      this.pickups.push({
        x: Math.cos(a) * d, y: Math.sin(a) * d, kind: "mod",
        mod: this.rng.int(0, MODS.length - 1), life: 99999, t: 0, vy: 0,
      });
    }

    // Three PRIME bands: heavier, meaner, and worth two mods when they fall.
    const pool: number[] = [];
    for (let i = 1; i < this.squads.length; i++) pool.push(i);
    for (let k = 0; k < 3 && pool.length; k++) {
      const idx = pool.splice(this.rng.int(0, pool.length - 1), 1)[0];
      const sq = this.squads[idx];
      sq.elite = true;
      sq.tier = 1;
      sq.color = 5;
      sq.name = PRIME_NAMES[k % PRIME_NAMES.length];
      sq.ai.aggression *= 1.12;
      sq.radius = 168;
      for (const b of sq.bots) {
        b.maxHp = Math.round(CFG.botHp * 1.32 * (b.slot === HEAVY_SLOT ? HEAVY_HP : 1));
        b.hp = b.maxHp;
        b.name = `${sq.name}-${b.slot + 1}`;
      }
    }

    this.pSquad = this.squads[0];
    this.player = this.pSquad.bots[0];
    this.pSquad.ai.aggression = 1;
    this.botsAlive = this.bots.length;
    this.squadsAlive = this.squads.length;
    this.zone.nextCx = 0; this.zone.nextCy = 0;
  }

  /* ------------------------------------------------------------------- step */

  step(dt: number, cmd: PlayerCmd) {
    if (this.intro > 0) { this.stepIntro(dt); return; }
    this.time += dt;
    this.updateZone(dt);

    // spatial hash
    this.grid.clear();
    for (const b of this.bots) if (b.alive) this.grid.insert(b);

    this.updatePlayerSquad(dt, cmd);
    for (const sq of this.squads) {
      if (sq.eliminated) continue;
      if (!sq.isPlayer) this.thinkAI(sq, dt);
      this.updateSquadState(sq, dt);
      this.updateFormation(sq, dt);
    }

    for (const b of this.bots) if (b.alive) this.moveBot(b, dt);
    this.separate(dt);

    for (const sq of this.squads) if (!sq.eliminated) { this.buildRing(sq); this.buildSegs(sq); }

    this.wireVsBots(dt);
    this.loopInteriors(dt);
    this.wireVsWires(dt);
    this.updateGuns(dt);
    this.updateBullets(dt);
    this.updateCores(dt);
    this.updatePickups(dt);
    this.updateSurge(dt);
    this.zoneDamage(dt);

    this.fx.update(dt);
    this.updateFeed(dt);
    this.computeThreat();
    this.updateTips();
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
  }

  /** The drop: bands fall into the yard before anything is allowed to shoot. */
  private stepIntro(dt: number) {
    this.intro -= dt;
    const elapsed = CFG.introTime - this.intro;
    for (const b of this.bots) {
      if (b.drop <= 0) continue;
      if (elapsed < b.dropDelay) continue;
      b.drop = Math.max(0, b.drop - dt / CFG.dropFall);
      b.ang = b.squad.aimAng;
      if (b.drop <= 0) {
        this.fx.ring(b.x, b.y, 6, 78, 0.4, this.teamGlow(b.squad), 4);
        this.fx.decal(b.x, b.y, 62, "decal-scorch", 8);
        psys.play(this.fx, "land", b.x, b.y, { scale: 0.85, budget: b.squad.isPlayer ? 1 : 0.5 });
        audio.play("boost", { x: b.x, y: b.y, vol: b.squad.isPlayer ? 0.6 : 0.2, rate: 0.8 });
        if (b.isPlayer) this.fx.addShake(7);
        if (b.squad.isPlayer && b.slot === CFG.squadSize - 1) {
          audio.play("wire-online", { vol: 0.95 });
          this.fx.addFlash(0.22, "#a7f4ff");
        }
      }
    }
    for (const sq of this.squads) { this.buildRing(sq); this.buildSegs(sq); }
    this.fx.update(dt);
    this.updateFeed(dt);
    if (this.intro <= 0) {
      this.intro = 0;
      for (const b of this.bots) b.drop = 0;
      this.pushToast("CIRCUIT LIVE", "32 bands in the yard", "#5fe6ff");
      this.pushFeed("3 PRIME BANDS DROPPED — heavier, and worth two mods", "#7fffd8");
    }
  }

  /* ------------------------------------------------------------------- zone */

  private updateZone(dt: number) {
    const z = this.zone;
    z.t -= dt;
    if (z.stage < 0) {
      if (z.t <= 0) this.advanceZone();
      return;
    }
    if (z.phase === 0) {
      if (z.t <= 0) {
        z.phase = 1;
        const st = CFG.zoneStages[z.stage];
        z.t = st.shrink;
        this.pushFeed("THE COLLAPSE IS CLOSING", "#ff8a3c");
        audio.play("zone-close", { vol: 0.85 });
      }
    } else {
      const st = CFG.zoneStages[z.stage];
      const k = 1 - clamp(z.t / st.shrink, 0, 1);
      z.r = z.prev + (z.target - z.prev) * k;
      z.cx = z.cx + (z.nextCx - z.cx) * Math.min(1, dt * 1.6);
      z.cy = z.cy + (z.nextCy - z.cy) * Math.min(1, dt * 1.6);
      if (z.t <= 0) this.advanceZone();
    }
  }

  private advanceZone() {
    const z = this.zone;
    z.stage++;
    if (z.stage >= CFG.zoneStages.length) { z.stage = CFG.zoneStages.length - 1; z.t = 999; return; }
    const st = CFG.zoneStages[z.stage];
    z.prev = z.r;
    z.target = st.r;
    z.dps = st.dps;
    z.phase = 0;
    z.t = st.hold;
    // drift the next centre inside the current circle
    const a = this.rng.angle();
    const maxDrift = Math.max(0, z.r - st.r) * 0.62;
    z.nextCx = z.cx + Math.cos(a) * this.rng.range(0, maxDrift);
    z.nextCy = z.cy + Math.sin(a) * this.rng.range(0, maxDrift);
    if (z.stage > 0) this.pushFeed(`COLLAPSE STAGE ${z.stage + 1}`, "#ffbb55");
    audio.play("zone-warn", { vol: 0.7 });
  }

  private zoneDamage(dt: number) {
    const z = this.zone;
    if (z.stage < 0) return;
    for (const b of this.bots) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - z.cx, b.y - z.cy);
      if (d > z.r) {
        this.dmgStat.zone += z.dps * dt;
        this.damage(b, z.dps * dt, null, true);
        if (b.isPlayer && this.rng.chance(dt * 8)) {
          this.fx.particle({
            x: b.x + this.rng.range(-20, 20), y: b.y + this.rng.range(-20, 20),
            vx: this.rng.range(-30, 30), vy: this.rng.range(-70, -20),
            life: 0.5, max: 0.5, size: 16, color: "#ff7a3c", tex: "p-glow", grow: -14,
          });
        }
      }
    }
  }

  /* ---------------------------------------------------------- player squad */

  private updatePlayerSquad(dt: number, cmd: PlayerCmd) {
    const sq = this.pSquad;
    const p = this.player;

    // aim always follows the cursor, from the band anchor
    const ax = this.anchorX(sq), ay = this.anchorY(sq);
    const want = Math.atan2(cmd.aimY - ay, cmd.aimX - ax);
    sq.aimAng = angleLerp(sq.aimAng, want, 1 - Math.exp(-16 * dt));

    if (cmd.formation >= 0 && cmd.formation !== sq.formation) {
      sq.formation = cmd.formation as FormationId;
      audio.play("form-swap", { vol: 0.55 });
      this.fx.ring(ax, ay, sq.radius * 0.4, sq.radius * 1.25, 0.35, "#8fe8ff", 3);
    }
    if (cmd.radiusDelta) {
      const max = CFG.radiusMax * (1 + 0.30 * (sq.mods.long || 0));
      sq.radius = clamp(sq.radius + cmd.radiusDelta, CFG.radiusMin, max);
    }

    if (cmd.mark) this.doMark(sq, cmd.aimX, cmd.aimY);

    // spin
    const wantSpin = cmd.spin && sq.energy > 1 && sq.brownout <= 0 && sq.alive > 1;
    sq.ai.spinWant = wantSpin ? 1 : 0;

    if (cmd.cinch) this.tryCinch(sq);

    if (p.alive) {
      if (cmd.boost && sq.boostCd <= 0) {
        sq.boost = CFG.boostTime; sq.boostCd = CFG.boostCd;
        audio.play("boost", { vol: 0.7 });
        this.fx.ring(p.x, p.y, 8, 62, 0.3, "#a7f4ff", 3);
      }
      const spd = this.botSpeed(p) * (sq.boost > 0 ? CFG.boostMul : 1) * FORMATIONS[sq.formation].speed;
      const len = Math.hypot(cmd.mx, cmd.my) || 1;
      const nx = cmd.mx / len * Math.min(1, len), ny = cmd.my / len * Math.min(1, len);
      p.sx = p.x + nx * spd; p.sy = p.y + ny * spd;
      const accel = sq.boost > 0 ? 26 : 15;
      p.vx = approach(p.vx, nx * spd, accel, dt);
      p.vy = approach(p.vy, ny * spd, accel, dt);
      if (sq.boost > 0 && this.rng.chance(dt * 40)) {
        this.fx.particle({
          x: p.x - p.vx * 0.03, y: p.y - p.vy * 0.03, vx: this.rng.range(-25, 25), vy: this.rng.range(-25, 25),
          life: 0.3, max: 0.3, size: 22, color: "#5fe6ff", tex: "p-glow", grow: -34,
        });
      }
    }
  }

  private doMark(sq: Squad, wx: number, wy: number) {
    let best: Bot | null = null, bd = 240 * 240;
    for (const b of this.bots) {
      if (!b.alive || b.squad === sq) continue;
      const d = dist2(b.x, b.y, wx, wy);
      if (d < bd) { bd = d; best = b; }
    }
    sq.markTarget = best;
    sq.markX = best ? best.x : wx;
    sq.markY = best ? best.y : wy;
    sq.markT = best ? 7 : 4;
    if (best) {
      audio.play("mark", { vol: 0.75, rate: 1.0 });
      this.fx.ring(best.x, best.y, 46, 20, 0.3, "#ffe066", 3);
      this.pushToast("FOCUS", best.squad.name, "#ffe066");
    } else {
      audio.play("mark", { vol: 0.5, rate: 0.82 });
      this.fx.ring(wx, wy, 8, 54, 0.4, "#8fe8ff", 3);
    }
  }

  private tryCinch(sq: Squad) {
    if (sq.cinchState !== 0) return;
    if (sq.cinchCharge < CFG.cinchChargeMax || sq.alive < 2) {
      if (sq.isPlayer) {
        audio.play("denied", { vol: 0.45 });
        this.pushToast("CINCH NOT CHARGED", "cut rivals with the wire to charge it", "#8fa3b8");
      }
      return;
    }
    if (sq.energy < CFG.cinchCost) {
      if (sq.isPlayer) audio.play("denied", { vol: 0.5 });
      return;
    }
    sq.cinchState = 1; sq.cinchT = 0;
    sq.energy -= CFG.cinchCost;
    sq.cinchCharge = 0;
    if (sq.isPlayer) {
      audio.play("cinch-charge", { vol: 0.9 });
      this.fx.chroma = 1;
    }
  }

  /* ------------------------------------------------------------ squad state */

  anchorX(sq: Squad) {
    const l = sq.bots[0];
    if (sq.isPlayer) return l.x;
    for (const b of sq.bots) if (b.alive) return b.x;
    return l.x;
  }
  anchorY(sq: Squad) {
    const l = sq.bots[0];
    if (sq.isPlayer) return l.y;
    for (const b of sq.bots) if (b.alive) return b.y;
    return l.y;
  }
  anchorBot(sq: Squad): Bot {
    if (sq.isPlayer) return sq.bots[0];
    for (const b of sq.bots) if (b.alive) return b;
    return sq.bots[0];
  }

  botSpeed(b: Bot) {
    const sq = b.squad;
    const base = b.isPlayer ? CFG.playerSpeed : (sq.isPlayer ? CFG.playerSpeed : CFG.enemySpeed);
    const role = b.slot === HEAVY_SLOT ? HEAVY_SPEED : 1;
    return base * role * (1 + 0.13 * (sq.mods.servo || 0)) * (1 + sq.tier * 0.02);
  }

  private updateSquadState(sq: Squad, dt: number) {
    if (sq.surge > 0) {
      sq.surge -= dt;
      sq.energy = CFG.wireEnergyMax;
      sq.brownout = 0;
      if (sq.isPlayer && this.rng.chance(dt * 22)) {
        const b = sq.ring[this.rng.int(0, Math.max(0, sq.ring.length - 1))];
        if (b) this.fx.particle({
          x: b.x + this.rng.range(-24, 24), y: b.y + this.rng.range(-24, 24),
          vx: this.rng.range(-40, 40), vy: this.rng.range(-60, -10),
          life: 0.4, max: 0.4, size: 14, color: "#ffffff", tex: "p-glow", grow: -22,
        });
      }
      if (sq.surge <= 0 && sq.isPlayer) this.pushToast("SURGE SPENT", "", "#8fa3b8");
    }

    // energy
    sq.energyDelay -= dt;
    if (sq.brownout > 0) {
      sq.brownout -= dt;
      if (sq.brownout <= 0) {
        sq.energy = CFG.wireEnergyMax * (sq.mods.ghost ? 1 : 0.35);
        if (sq.isPlayer) { audio.play("wire-online", { vol: 0.8 }); this.pushToast("WIRE ONLINE", "", "#5fe6ff"); }
      }
    } else if (sq.energyDelay <= 0) {
      const regen = CFG.wireRegen * (1 + 0.55 * (sq.mods.super || 0)) * (1 + sq.tier * 0.03);
      sq.energy = Math.min(CFG.wireEnergyMax, sq.energy + regen * dt);
    }

    // spin blend
    const want = sq.ai.spinWant && sq.energy > 0.5 && sq.brownout <= 0 ? 1 : 0;
    sq.spin = approach(sq.spin, want, 9, dt);
    if (want && sq.spin > 0.1) {
      sq.energy = Math.max(0, sq.energy - CFG.spinCost * dt * sq.spin);
      sq.energyDelay = CFG.wireRegenDelay;
      // Slots must never outrun the bots that have to stand in them, so the
      // whirl rate falls off as the band widens: tight bands are the blender.
      const rate = Math.min(CFG.spinRateMax, CFG.spinTangential / Math.max(50, this.effRadius(sq)));
      sq.spinPhase += rate * sq.spin * dt;

    }
    if (sq.energy <= 0 && sq.brownout <= 0) {
      sq.brownout = CFG.brownoutTime * (sq.mods.ghost ? 0.45 : 1);
      sq.spin = 0;
      if (sq.isPlayer) {
        audio.play("wire-snap", { vol: 0.95 });
        this.pushToast("WIRE DOWN", "energy exhausted", "#ff5f5f");
        this.fx.addShake(6);
      }
      for (let i = 0; i < sq.ring.length; i++) {
        const a = sq.ring[i], b = sq.ring[(i + 1) % sq.ring.length];
        this.fx.sparks((a.x + b.x) / 2, (a.y + b.y) / 2, 6, "#ff6a6a", 200, 6);
      }
    }
    if (sq.isPlayer) {
      // the whirl is a held layer, not a stutter of one-shots
      audio.loop("spin-hum", sq.spin * 0.5, 0.85 + sq.spin * 0.55);
      audio.loop("wire-hum", this.wireLive(sq) ? 0.10 + 0.16 * (sq.energy / CFG.wireEnergyMax) : 0, 1);
      if (sq.energy < 22 && sq.brownout <= 0) {
        this.lowEnergyWarn -= dt;
        if (this.lowEnergyWarn <= 0) { this.lowEnergyWarn = 0.55; audio.play("low-energy", { vol: 0.35 }); }
      } else this.lowEnergyWarn = 0;
    }

    // cinch state machine
    if (sq.cinchState === 1) {
      sq.cinchT += dt;
      sq.cinchScale = 1 - 0.80 * Math.pow(sq.cinchT / CFG.cinchIn, 1.6);
      if (sq.cinchT >= CFG.cinchIn) { sq.cinchState = 2; sq.cinchT = 0; this.detonateCinch(sq); }
    } else if (sq.cinchState === 2) {
      sq.cinchT += dt;
      sq.cinchScale = 0.2;
      if (sq.cinchT >= CFG.cinchHold) { sq.cinchState = 3; sq.cinchT = 0; }
    } else if (sq.cinchState === 3) {
      sq.cinchT += dt;
      sq.cinchScale = 0.2 + 0.8 * (sq.cinchT / CFG.cinchOut);
      if (sq.cinchT >= CFG.cinchOut) { sq.cinchState = 0; sq.cinchScale = 1; }
    }

    if (sq.boost > 0) sq.boost -= dt;
    if (sq.boostCd > 0) sq.boostCd -= dt;
    if (sq.markT > 0) {
      sq.markT -= dt;
      if (sq.markTarget && !sq.markTarget.alive) { sq.markTarget = null; }
      if (sq.markT <= 0) sq.markTarget = null;
    }
    for (let i = 0; i < 4; i++) sq.wireHot[i] *= Math.exp(-4 * dt);
  }

  private detonateCinch(sq: Squad) {
    const ring = sq.ring;
    const cx = this.bandCx(sq), cy = this.bandCy(sq);
    const r = sq.radius * 1.05;
    const dmg = CFG.cinchDamage * (1 + 0.35 * (sq.mods.barb || 0)) * (sq.isPlayer ? 1 : 0.62 * DIFFICULTIES[this.difficulty].dmgMul);
    const poly: number[] = [];
    for (const b of ring) { poly.push(b.x, b.y); }
    let hits = 0;
    for (const b of this.bots) {
      if (!b.alive || b.squad === sq) continue;
      const d = Math.hypot(b.x - cx, b.y - cy);
      const inside = d < r * 1.15 || (poly.length >= 6 && pointInPoly(poly, b.x, b.y));
      if (!inside) continue;
      hits++; this.dmgStat.cinch += dmg;
      const a = Math.atan2(b.y - cy, b.x - cx);
      b.vx += Math.cos(a) * 620; b.vy += Math.sin(a) * 620;
      this.damage(b, dmg, sq);
    }
    this.fx.ring(cx, cy, r * 0.15, r * 2.1, 0.5, sq.isPlayer ? "#a7f4ff" : "#ffb0b0", 9);
    this.fx.ring(cx, cy, r * 0.1, r * 1.3, 0.3, "#ffffff", 4);
    this.fx.anim("fx-cinch", cx, cy, r * 3.0, 0.55, 8);
    psys.play(this.fx, "cinch", cx, cy, { scale: r / 150, tint: sq.isPlayer ? null : this.teamGlow(sq), budget: sq.isPlayer ? 1 : 0.4 });
    if (sq.isPlayer) {
      this.fx.addShake(15); this.fx.addFlash(0.5, "#bff0ff"); this.fx.chroma = 1.4;
      this.hitStop = Math.max(this.hitStop, hits > 0 ? 0.16 : 0.07);
      audio.play("cinch-boom", { vol: 1.0 });
      audio.duck(0.4, 0.5);
      if (hits >= 3) this.pushToast("CINCH", `${hits} caught in the loop`, "#a7f4ff");
    } else {
      audio.play("cinch-boom", { x: cx, y: cy, vol: 0.6 });
    }
    this.lastCinchTime = this.time;
  }

  bandCx(sq: Squad) {
    const f = FORMATIONS[sq.formation];
    return this.anchorX(sq) + Math.cos(sq.aimAng) * f.a * this.effRadius(sq);
  }
  bandCy(sq: Squad) {
    const f = FORMATIONS[sq.formation];
    return this.anchorY(sq) + Math.sin(sq.aimAng) * f.a * this.effRadius(sq);
  }
  effRadius(sq: Squad) {
    const f = FORMATIONS[sq.formation];
    return Math.min(sq.radius, 330 / f.a) * sq.cinchScale;
  }

  /* --------------------------------------------------------- formation slots */

  private updateFormation(sq: Squad, dt: number) {
    const anchor = this.anchorBot(sq);
    const ax = this.anchorX(sq), ay = this.anchorY(sq);
    const f = FORMATIONS[sq.formation];
    const R = this.effRadius(sq);
    const A = sq.aimAng;
    const ca = Math.cos(A), sa = Math.sin(A);
    const cx = ax + ca * f.a * R, cy = ay + sa * f.a * R;

    const followers: Bot[] = [];
    for (const b of sq.bots) if (b.alive && b !== anchor) followers.push(b);
    const n = followers.length;
    for (let i = 0; i < n; i++) {
      const t = Math.PI + ((i + 1) / (n + 1)) * TAU + sq.spinPhase * (sq.spin > 0.02 ? 1 : 0);
      const lx = f.a * R * Math.cos(t), ly = f.b * R * Math.sin(t);
      followers[i].sx = cx + ca * lx - sa * ly;
      followers[i].sy = cy + sa * lx + ca * ly;
    }
    // rescue overrides: a follower peels off to reboot a downed squadmate
    let rescuer: Bot | null = null;
    let bestCore: Bot | null = null, bestD = Infinity;
    for (const b of sq.bots) {
      if (b.alive || b.coreTimer <= 0) continue;
      // prefer the player's core, then whoever is closest
      const pri = b.isPlayer ? -1e6 : 0;
      const d = pri + Math.hypot(b.x - ax, b.y - ay);
      if (d < bestD) { bestD = d; bestCore = b; }
    }
    if (bestCore && n > 0) {
      let best: Bot | null = null, bd = Infinity;
      for (const b of followers) {
        const d = dist2(b.x, b.y, bestCore.x, bestCore.y);
        if (d < bd) { bd = d; best = b; }
      }
      rescuer = best;
      if (rescuer) {
        const far = Math.hypot(bestCore.x - ax, bestCore.y - ay);
        // only break formation when the core is actually reachable
        if (far < 1250) { rescuer.sx = bestCore.x; rescuer.sy = bestCore.y; }
      }
    }
    // A single hurt bot may peel off for a repair cell — never the whole band,
    // and never while the shape is what is keeping the squad alive.
    const taken = this.claimed;
    taken.clear();
    for (const b of followers) {
      if (b === rescuer) continue;
      if (b.hp > b.maxHp * 0.62) continue;
      let bp: Pickup | null = null, bd = 400 * 400;
      for (const p of this.pickups) {
        if (p.kind !== "cell" || taken.has(p)) continue;
        const d = dist2(p.x, p.y, b.x, b.y);
        if (d < bd) { bd = d; bp = p; }
      }
      if (bp) { taken.add(bp); b.sx = bp.x; b.sy = bp.y; }
    }
  }

  /* ------------------------------------------------------------- movement */

  private moveBot(b: Bot, dt: number) {
    const sq = b.squad;
    if (!b.isPlayer) {
      const dx = b.sx - b.x, dy = b.sy - b.y;
      const d = Math.hypot(dx, dy);
      let spd = this.botSpeed(b) * (sq.isPlayer ? CFG.allySpeedMul : 1.35) * FORMATIONS[sq.formation].speed * (1 + sq.spin * 0.4);
      if (sq.boost > 0) spd *= CFG.boostMul;
      // arrive: ease into the slot so the band doesn't jitter
      const want = d > 6 ? Math.min(spd, d * 5.5) : 0;
      const nx = d > 0.001 ? dx / d : 0, ny = d > 0.001 ? dy / d : 0;
      // steer around cover instead of grinding into it
      let ax2 = nx, ay2 = ny;
      if (want > 1) {
        for (const p of this.pylons) {
          const dx2 = p.x - b.x, dy2 = p.y - b.y;
          const along = dx2 * nx + dy2 * ny;
          if (along < 0 || along > 220) continue;
          const side = dx2 * -ny + dy2 * nx;
          const clear = p.r + CFG.botRadius + 16;
          if (Math.abs(side) > clear) continue;
          const push = (clear - Math.abs(side)) / clear;
          const sgn = side >= 0 ? -1 : 1;
          ax2 += -ny * sgn * push * 1.6;
          ay2 += nx * sgn * push * 1.6;
        }
        const l2 = Math.hypot(ax2, ay2) || 1;
        ax2 /= l2; ay2 /= l2;
      }
      b.vx = approach(b.vx, ax2 * want, 13, dt);
      b.vy = approach(b.vy, ay2 * want, 13, dt);
    }
    const snarer = b.snared > 0.15 && b.snaredBy >= 0 ? this.squads[b.snaredBy] : null;
    const drag = snarer ? CFG.snareSlow / (1 + 0.35 * (snarer.mods.snare || 0)) : 1;
    b.x += b.vx * dt * drag; b.y += b.vy * dt * drag;

    // pylon collision
    for (const p of this.pylons) {
      const dx = b.x - p.x, dy = b.y - p.y;
      const rr = p.r + CFG.botRadius;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (rr - d) / d;
        b.x += dx * push; b.y += dy * push;
        const dot = (b.vx * dx + b.vy * dy) / d2;
        if (dot < 0) { b.vx -= dx * dot; b.vy -= dy * dot; }
      }
    }
    // arena bound
    const d = Math.hypot(b.x, b.y);
    const lim = CFG.arenaRadius - CFG.botRadius;
    if (d > lim) {
      const k = lim / d;
      b.x *= k; b.y *= k;
      b.vx *= 0.5; b.vy *= 0.5;
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 12) b.ang = angleLerp(b.ang, Math.atan2(b.vy, b.vx), 1 - Math.exp(-11 * dt));
    else if (b.target && b.target.alive) b.ang = angleLerp(b.ang, Math.atan2(b.target.y - b.y, b.target.x - b.x), 1 - Math.exp(-8 * dt));
    b.wobble += dt * (2 + sp * 0.012);
    b.hitFlash = Math.max(0, b.hitFlash - dt * 4);
    b.muzzle = Math.max(0, b.muzzle - dt * 12);
    b.lastHurt += dt;
    b.spawnT = Math.max(0, b.spawnT - dt);
    b.snared = Math.max(0, b.snared - dt * 3.2);
    if (b.snared <= 0) b.snaredBy = -1;
    if (b.lastHurt > CFG.botRegenDelay && b.hp < b.maxHp) {
      b.hp = Math.min(b.maxHp, b.hp + CFG.botRegen * dt);
    }
    // thruster smoke
    if (sp > 90 && this.rng.chance(dt * 14)) {
      const a = b.ang + Math.PI;
      this.fx.particle({
        x: b.x + Math.cos(a) * 13, y: b.y + Math.sin(a) * 13,
        vx: Math.cos(a) * 40 + this.rng.range(-18, 18), vy: Math.sin(a) * 40 + this.rng.range(-18, 18),
        life: 0.28, max: 0.28, size: 9, color: sq.isPlayer ? "#5fe6ff" : "#8899aa",
        tex: "p-glow", grow: -12, drag: 3,
      });
    }
  }

  private separate(dt: number) {
    const near: Bot[] = this.scratch;
    const R = CFG.botRadius * 2;
    for (const b of this.bots) {
      if (!b.alive) continue;
      this.grid.query(b.x - R, b.y - R, b.x + R, b.y + R, near);
      for (const o of near) {
        if (o === b || o.id < b.id) continue;
        const dx = o.x - b.x, dy = o.y - b.y;
        const d2v = dx * dx + dy * dy;
        if (d2v > R * R || d2v < 1e-6) continue;
        const d = Math.sqrt(d2v);
        const push = (R - d) * 0.5;
        const nx = dx / d, ny = dy / d;
        b.x -= nx * push; b.y -= ny * push;
        o.x += nx * push; o.y += ny * push;
      }
    }
  }

  /* ----------------------------------------------------------------- wires */

  private buildRing(sq: Squad) {
    sq.ring.length = 0;
    for (const b of sq.bots) if (b.alive && b.drop <= 0) sq.ring.push(b);
    if (sq.ring.length < 3) return;
    // Order the loop by angle about its own centre so the wire polygon never
    // folds into a bow-tie when bots are shoved out of formation.
    let cx = 0, cy = 0;
    for (const b of sq.ring) { cx += b.x; cy += b.y; }
    cx /= sq.ring.length; cy /= sq.ring.length;
    sq.ring.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  }

  /** Rebuild the cached segment list; every consumer this step reuses it. */
  private buildSegs(sq: Squad) {
    const r = sq.ring;
    sq.segs.length = 0;
    if (r.length < 2) return;
    if (r.length === 2) { sq.segs.push([r[0], r[1]]); return; }
    for (let i = 0; i < r.length; i++) sq.segs.push([r[i], r[(i + 1) % r.length]]);
  }

  wireLive(sq: Squad) { return sq.brownout <= 0 && sq.energy > 0 && sq.ring.length >= 2; }

  /** A filament stretched past its limit goes slack: no cut, no block. */
  segTaut(a: Bot, b: Bot) {
    return dist2(a.x, a.y, b.x, b.y) <= CFG.wireMaxLen * CFG.wireMaxLen;
  }

  wireSegs(sq: Squad): [Bot, Bot][] { return sq.segs; }

  private wireVsBots(dt: number) {
    const near: Bot[] = this.scratch;
    const thick = CFG.wireThickness + CFG.botRadius;
    for (const sq of this.squads) {
      if (sq.eliminated || !this.wireLive(sq)) continue;
      const segs = this.wireSegs(sq);
      const spinBonus = 1 + sq.spin * (CFG.spinDamageMul - 1);
      const boostBonus = sq.boost > 0 ? 1.5 : 1;
      const modMul = (1 + 0.35 * (sq.mods.barb || 0) + 0.05 * (sq.mods.long || 0)) * (sq.isPlayer ? CFG.playerWireMul : 1) * (sq.surge > 0 ? CFG.surgeDmg : 1);
      const diffMul = sq.isPlayer ? 1 : DIFFICULTIES[this.difficulty].dmgMul * (1 + sq.tier * 0.06);
      const dps = CFG.wireDps * spinBonus * boostBonus * modMul * diffMul * FORMATIONS[sq.formation].dmg;
      const kb = CFG.knockback * (1 + 1.3 * (sq.mods.kinetic || 0)) * spinBonus;
      for (let si = 0; si < segs.length; si++) {
        const [a, b] = segs[si];
        if (!this.segTaut(a, b)) continue;
        const x0 = Math.min(a.x, b.x) - thick, x1 = Math.max(a.x, b.x) + thick;
        const y0 = Math.min(a.y, b.y) - thick, y1 = Math.max(a.y, b.y) + thick;
        this.grid.query(x0, y0, x1, y1, near);
        for (const o of near) {
          if (o.squad === sq || !o.alive) continue;
          const info = segPointInfo(a.x, a.y, b.x, b.y, o.x, o.y);
          if (info.d2 > thick * thick) continue;
          const d = Math.sqrt(info.d2) || 0.001;
          const dealt = dps * dt;
          this.dmgStat.wire += dealt;
          const wasAlive = o.alive;
          this.damage(o, dealt, sq);
          if (wasAlive && !o.alive && sq.mods.flash) this.flashover(o.x, o.y, sq);
          const nx = (o.x - info.cx) / d, ny = (o.y - info.cy) / d;
          o.vx += nx * kb * dt * 6; o.vy += ny * kb * dt * 6;
          sq.energy = Math.max(0, sq.energy - CFG.wireHitCost * dt);
          sq.energyDelay = CFG.wireRegenDelay;
          sq.wireHot[si % 4] = 1;
          if (sq.mods.siphon) {
            const heal = dealt * 0.22 * sq.mods.siphon;
            for (const m of sq.bots) if (m.alive && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + heal / sq.ring.length);
          }
          if (this.rng.chance(dt * 26)) {
            this.fx.wireCut(info.cx, info.cy, this.teamGlow(sq));
            audio.play("wire-cut", { x: info.cx, y: info.cy, vol: 0.22, rate: 0.9 + this.rng.range(0, 0.35), throttle: 0.075 });
          }
        }
      }
    }
  }

  /** Periodically a surge cell falls inside the ring: whoever takes it gets a
   *  window of free wire energy, so it is always worth contesting. */
  private updateSurge(dt: number) {
    if (this.surgeActive || this.over) { this.surgeT -= dt * 0.35; return; }
    this.surgeT -= dt;
    if (this.surgeT > 0) return;
    this.surgeT = CFG.surgeEvery;
    const z = this.zone;
    const a = this.rng.angle();
    const r = Math.max(60, (z.stage < 0 ? CFG.arenaRadius : z.r) * 0.55) * Math.sqrt(this.rng.next());
    this.pickups.push({
      x: z.cx + Math.cos(a) * r, y: z.cy + Math.sin(a) * r,
      kind: "surge", mod: 0, life: CFG.surgeLife, t: 0, vy: 0,
    });
    this.surgeActive = true;
    this.pushFeed("SURGE CELL DROPPED — contested", "#ffffff");
    this.pushToast("SURGE CELL", "free wire energy to whoever takes it", "#ffffff");
    audio.play("zone-warn", { vol: 0.6, rate: 1.3 });
  }

  surgeCell(): Pickup | null {
    for (const p of this.pickups) if (p.kind === "surge") return p;
    return null;
  }

  /** FLASHOVER: a bot cut down by the wire detonates. */
  private flashover(x: number, y: number, sq: Squad) {
    const stacks = sq.mods.flash || 0;
    const dmg = 44 * stacks;
    const r = 110 + 22 * stacks;
    const near: Bot[] = [];
    this.grid.query(x - r, y - r, x + r, y + r, near);
    for (const o of near) {
      if (!o.alive || o.squad === sq) continue;
      if (dist2(o.x, o.y, x, y) > r * r) continue;
      const a = Math.atan2(o.y - y, o.x - x);
      o.vx += Math.cos(a) * 240; o.vy += Math.sin(a) * 240;
      this.damage(o, dmg, sq);
    }
    this.fx.explode(x, y, "#ffb45c", 1.25);
    this.fx.ring(x, y, 12, r, 0.4, "#ffb45c", 5);
    audio.play("cinch-boom", { x, y, vol: 0.4, rate: 1.35 });
    if (sq.isPlayer) this.fx.addShake(5);
  }

  /** Anything standing inside a closed loop is caught in the field it encloses:
   *  it bleeds and it drags. Encircling is a weapon in its own right. */
  private loopInteriors(dt: number) {
    const near: Bot[] = this.scratch;
    const poly: number[] = [];
    for (const sq of this.squads) {
      if (sq.eliminated || !this.wireLive(sq) || sq.ring.length < 3) continue;
      let taut = true;
      for (const [a, b] of this.wireSegs(sq)) if (!this.segTaut(a, b)) { taut = false; break; }
      if (!taut) continue;
      poly.length = 0;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const b of sq.ring) {
        poly.push(b.x, b.y);
        if (b.x < x0) x0 = b.x; if (b.x > x1) x1 = b.x;
        if (b.y < y0) y0 = b.y; if (b.y > y1) y1 = b.y;
      }
      const modMul = (1 + 0.35 * (sq.mods.barb || 0)) * (sq.isPlayer ? CFG.playerWireMul : 1);
      const diffMul = sq.isPlayer ? 1 : DIFFICULTIES[this.difficulty].dmgMul * (1 + sq.tier * 0.06);
      const dps = CFG.wireDps * CFG.snareDpsMul * (1 + 1.2 * (sq.mods.snare || 0)) * modMul * diffMul * (1 + sq.spin * 0.5);
      this.grid.query(x0, y0, x1, y1, near);
      for (const o of near) {
        if (!o.alive || o.squad === sq) continue;
        if (!pointInPoly(poly, o.x, o.y)) continue;
        o.snared = 1;
        o.snaredBy = sq.id;
        this.damage(o, dps * dt, sq);
        sq.energy = Math.max(0, sq.energy - CFG.wireHitCost * 0.45 * dt);
        sq.energyDelay = CFG.wireRegenDelay;
        if (this.rng.chance(dt * 5)) {
          this.fx.particle({
            x: o.x + this.rng.range(-16, 16), y: o.y + this.rng.range(-16, 16),
            vx: this.rng.range(-40, 40), vy: this.rng.range(-40, 40),
            life: 0.3, max: 0.3, size: 13, color: this.teamGlow(sq), tex: "p-spark", grow: -18,
          });
        }
      }
    }
  }

  private wireVsWires(dt: number) {
    const live: Squad[] = [];
    for (const sq of this.squads) if (!sq.eliminated && this.wireLive(sq) && sq.ring.length >= 3) live.push(sq);
    for (let i = 0; i < live.length; i++) {
      const A = live[i];
      const ax = this.anchorX(A), ay = this.anchorY(A);
      for (let j = i + 1; j < live.length; j++) {
        const B = live[j];
        const bx = this.anchorX(B), by = this.anchorY(B);
        const reach = (A.radius + B.radius) * 2.6 + 260;
        if (dist2(ax, ay, bx, by) > reach * reach) continue;
        const sa = this.wireSegs(A), sb = this.wireSegs(B);
        for (let m = 0; m < sa.length; m++) {
          const [p0, p1] = sa[m];
          if (!this.segTaut(p0, p1)) continue;
          for (let n = 0; n < sb.length; n++) {
            const [q0, q1] = sb[n];
            if (!this.segTaut(q0, q1)) continue;
            const hit = segIntersect(p0.x, p0.y, p1.x, p1.y, q0.x, q0.y, q1.x, q1.y);
            if (!hit) continue;
            const aPow = 1 + A.spin * 1.2 + (A.boost > 0 ? 0.6 : 0);
            const bPow = 1 + B.spin * 1.2 + (B.boost > 0 ? 0.6 : 0);
            const aHarm = 1 + 0.9 * (A.mods.harm || 0);
            const bHarm = 1 + 0.9 * (B.mods.harm || 0);
            A.energy = Math.max(0, A.energy - CFG.wireClashCost * dt * bPow * bHarm / aHarm);
            B.energy = Math.max(0, B.energy - CFG.wireClashCost * dt * aPow * aHarm / bHarm);
            A.energyDelay = CFG.wireRegenDelay; B.energyDelay = CFG.wireRegenDelay;
            A.wireHot[m % 4] = 1; B.wireHot[n % 4] = 1;
            if (this.rng.chance(dt * 22)) {
              psys.play(this.fx, "clash", hit.x, hit.y, { scale: 0.75, budget: 0.5 });
              audio.play("wire-clash", { x: hit.x, y: hit.y, vol: 0.4, rate: 0.85 + this.rng.range(0, 0.4), throttle: 0.06 });
            }
            if (A.isPlayer || B.isPlayer) this.fx.addShake(0.5);
          }
        }
      }
    }
  }

  /* ------------------------------------------------------------------ guns */

  private updateGuns(dt: number) {
    const near: Bot[] = this.scratch;
    for (const b of this.bots) {
      if (!b.alive || b.isPlayer) continue;
      const sq = b.squad;
      b.fireCd -= dt;
      const range = sq.isPlayer ? CFG.allyRange : CFG.enemyRange;
      // target selection
      if (!b.target || !b.target.alive || dist2(b.x, b.y, b.target.x, b.target.y) > range * range * 1.3) {
        b.target = this.findTarget(b, range * 1.15, near);
      }
      if (sq.markTarget && sq.markTarget.alive && dist2(b.x, b.y, sq.markTarget.x, sq.markTarget.y) < range * range * 1.4) {
        b.target = sq.markTarget;
      }
      if (!b.target) continue;
      const t = b.target;
      const d = Math.hypot(t.x - b.x, t.y - b.y);
      if (d > range || b.fireCd > 0) continue;
      if (this.blocked(b, t)) continue;
      const rate = sq.isPlayer
        ? CFG.allyFireRate * (1 + 0.35 * (sq.mods.repeat || 0))
        : CFG.enemyFireRate * (1 + sq.tier * 0.05) * DIFFICULTIES[this.difficulty].accMul;
      b.fireCd = (1 / rate) * this.rng.range(0.85, 1.15);
      this.fire(b, t);
    }
  }

  private findTarget(b: Bot, range: number, near: Bot[]): Bot | null {
    this.grid.query(b.x - range, b.y - range, b.x + range, b.y + range, near);
    let best: Bot | null = null, bd = range * range;
    for (const o of near) {
      if (!o.alive || o.squad === b.squad) continue;
      const d = dist2(b.x, b.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  private blocked(a: Bot, t: Bot) {
    for (const p of this.pylons) {
      const info = segPointInfo(a.x, a.y, t.x, t.y, p.x, p.y);
      if (info.d2 < p.r * p.r && info.t > 0.05 && info.t < 0.95) return true;
    }
    return false;
  }

  private fire(b: Bot, t: Bot) {
    const sq = b.squad;
    const lead = Math.hypot(t.x - b.x, t.y - b.y) / CFG.bulletSpeed;
    const px = t.x + t.vx * lead * 0.8, py = t.y + t.vy * lead * 0.8;
    let a = Math.atan2(py - b.y, px - b.x);
    const acc = sq.isPlayer ? 0.55 : 1 / Math.max(0.4, DIFFICULTIES[this.difficulty].accMul);
    a += this.rng.range(-1, 1) * CFG.bulletSpread * acc;
    b.ang = a;
    b.muzzle = 1;
    const dmg = (sq.isPlayer ? CFG.allyBulletDmg : CFG.enemyBulletDmg * DIFFICULTIES[this.difficulty].dmgMul * (1 + sq.tier * 0.05));
    const camD = dist2(b.x, b.y, this.player.x, this.player.y);
    if (camD > CFG.bulletLodRange * CFG.bulletLodRange) {
      // far from the camera: resolve statistically so 128 bots stay cheap
      if (this.rng.chance(CFG.lodHitChance)) { this.dmgStat.lod += dmg; this.damage(t, dmg, sq); }
      return;
    }
    this.spawnBullet(b.x + Math.cos(a) * 18, b.y + Math.sin(a) * 18, a, dmg, sq);
    audio.play(sq.isPlayer ? "shot-ally" : "shot-enemy", {
      x: b.x, y: b.y, vol: sq.isPlayer ? 0.30 : 0.185, rate: 0.92 + this.rng.range(0, 0.16), throttle: 0.055,
    });
    this.fx.particle({
      x: b.x + Math.cos(a) * 20, y: b.y + Math.sin(a) * 20, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60,
      life: 0.09, max: 0.09, size: 17, color: this.teamGlow(sq), tex: "p-glow", grow: -60,
    });
  }

  spawnBullet(x: number, y: number, a: number, dmg: number, sq: Squad) {
    if (this.bullets.length >= CFG.maxBullets) return;
    let bl: Bullet | undefined;
    for (const q of this.bullets) if (!q.active) { bl = q; break; }
    if (!bl) { bl = { x: 0, y: 0, vx: 0, vy: 0, life: 0, dmg: 0, squad: 0, friendly: false, hue: 0, active: false }; this.bullets.push(bl); }
    bl.x = x; bl.y = y;
    bl.vx = Math.cos(a) * CFG.bulletSpeed; bl.vy = Math.sin(a) * CFG.bulletSpeed;
    bl.life = 1.15; bl.dmg = dmg; bl.squad = sq.id; bl.friendly = sq.isPlayer; bl.hue = sq.color; bl.active = true;
  }

  private updateBullets(dt: number) {
    const near: Bot[] = this.scratch;
    for (const bl of this.bullets) {
      if (!bl.active) continue;
      bl.life -= dt;
      if (bl.life <= 0) { bl.active = false; continue; }
      const nx = bl.x + bl.vx * dt, ny = bl.y + bl.vy * dt;

      // wires absorb shots
      let absorbed = false;
      for (const sq of this.squads) {
        if (sq.eliminated || sq.id === bl.squad || !this.wireLive(sq)) continue;
        const ax = this.anchorX(sq), ay = this.anchorY(sq);
        const reach = sq.radius * 2.8 + 200;
        if (dist2(ax, ay, bl.x, bl.y) > reach * reach) continue;
        const segs = this.wireSegs(sq);
        for (let si = 0; si < segs.length; si++) {
          const [p0, p1] = segs[si];
          if (!this.segTaut(p0, p1)) continue;
          const hit = segIntersect(bl.x, bl.y, nx, ny, p0.x, p0.y, p1.x, p1.y);
          if (!hit) continue;
          const cost = CFG.wireBulletCost / FORMATIONS[sq.formation].block;
          sq.energy = Math.max(0, sq.energy - cost);
          sq.energyDelay = CFG.wireRegenDelay;
          sq.wireHot[si % 4] = 1;
          this.fx.sparks(hit.x, hit.y, 3, this.teamGlow(sq), 220, 5);
          this.fx.particle({ x: hit.x, y: hit.y, vx: 0, vy: 0, life: 0.16, max: 0.16, size: 26, color: this.teamGlow(sq), tex: "p-glow", grow: -70 });
          audio.play("wire-block", { x: hit.x, y: hit.y, vol: 0.35, rate: 0.9 + this.rng.range(0, 0.3), throttle: 0.05 });
          if (sq.mods.reflect && this.rng.chance(0.55)) {
            const back = Math.atan2(-bl.vy, -bl.vx) + this.rng.range(-0.2, 0.2);
            this.spawnBullet(hit.x, hit.y, back, bl.dmg * 1.1, sq);
          }
          absorbed = true;
          break;
        }
        if (absorbed) break;
      }
      if (absorbed) { bl.active = false; continue; }

      // pylons
      let blockedByPylon = false;
      for (const p of this.pylons) {
        if (dist2(nx, ny, p.x, p.y) < p.r * p.r) {
          this.fx.sparks(nx, ny, 3, "#c9d6e2", 160, 4);
          audio.play("bullet-wall", { x: nx, y: ny, vol: 0.22, throttle: 0.06 });
          blockedByPylon = true; break;
        }
      }
      if (blockedByPylon) { bl.active = false; continue; }

      // bots
      const r = CFG.botRadius + 4;
      this.grid.query(Math.min(bl.x, nx) - r, Math.min(bl.y, ny) - r, Math.max(bl.x, nx) + r, Math.max(bl.y, ny) + r, near);
      let hitBot: Bot | null = null;
      for (const o of near) {
        if (!o.alive || o.squad.id === bl.squad) continue;
        const info = segPointInfo(bl.x, bl.y, nx, ny, o.x, o.y);
        if (info.d2 < r * r) { hitBot = o; break; }
      }
      if (hitBot) {
        this.dmgStat.bullet += bl.dmg;
        this.damage(hitBot, bl.dmg, this.squads[bl.squad]);
        this.fx.impact(hitBot.x, hitBot.y, this.teamGlow(this.squads[bl.squad]));
        audio.play("hit", { x: hitBot.x, y: hitBot.y, vol: 0.28, rate: 0.9 + this.rng.range(0, 0.3), throttle: 0.04 });
        bl.active = false;
        continue;
      }
      bl.x = nx; bl.y = ny;
      if (bl.x * bl.x + bl.y * bl.y > CFG.arenaRadius * CFG.arenaRadius) bl.active = false;
    }
  }

  /* ---------------------------------------------------------------- damage */

  damage(b: Bot, amount: number, src: Squad | null, environmental = false) {
    if (!b.alive || amount <= 0) return;
    b.hp -= amount;
    b.lastHurt = 0;
    b.hitFlash = Math.min(1, b.hitFlash + amount * 0.02);
    if (src) {
      src.cinchCharge = Math.min(CFG.cinchChargeMax, src.cinchCharge + amount * CFG.cinchChargePerDamage * (1 + 0.6 * (src.mods.spool || 0)));
    }
    if (b.isPlayer && !environmental) this.fx.addShake(Math.min(4, amount * 0.22));
    if (b.hp <= 0) this.kill(b, src);
  }

  private kill(b: Bot, src: Squad | null) {
    b.alive = false;
    b.hp = 0;
    b.vx = b.vy = 0;
    b.coreTimer = CFG.coreLife;
    b.reboot = 0;
    b.target = null;
    const sq = b.squad;
    sq.alive--;
    this.botsAlive--;
    const near = dist2(b.x, b.y, this.player.x, this.player.y) < 1500 * 1500;
    const bs = b.isPlayer ? 1.35 : 1.0;
    this.fx.anim("fx-boom", b.x, b.y, 155 * bs, 0.5, 8);
    psys.play(this.fx, "boom", b.x, b.y, { scale: bs, budget: near ? 1 : 0.3 });
    this.fx.ring(b.x, b.y, 10, 118, 0.44, this.teamGlow(sq), 5);
    this.fx.decal(b.x, b.y, 74, "decal-scorch", 14);
    audio.play("bot-die", { x: b.x, y: b.y, vol: sq.isPlayer ? 0.95 : 0.55, rate: 0.9 + this.rng.range(0, 0.2) });
    if (src && src !== sq) {
      src.kills++;
      if (src.isPlayer) {
        this.killsThisRun++;
        this.combo = this.comboT > 0 ? this.combo + 1 : 1;
        this.comboT = 2.6;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.fx.text(b.x, b.y - 26, "DOWN", "#a7f4ff", 20, 0.9);
        audio.play("kill-chime", { vol: 0.55, rate: 1 + Math.min(4, this.combo - 1) * 0.11 });
        if (!this.firstBlood) {
          this.firstBlood = true;
          this.pushToast("FIRST CUT", "the yard knows you now", "#a7f4ff");
        }
        if (this.combo >= 2) {
          const names = ["", "", "DOUBLE CUT", "TRIPLE CUT", "QUAD CUT", "OVERLOAD", "MELTDOWN"];
          const label = names[Math.min(this.combo, names.length - 1)];
          this.pushToast(label, `${this.combo} chassis in ${(2.6 - this.comboT + 2.6).toFixed(1)}s`, this.combo >= 4 ? "#ffe066" : "#a7f4ff");
          this.fx.addFlash(0.10 + this.combo * 0.02, "#bff0ff");
          audio.play("combo", { vol: 0.5 + Math.min(0.35, this.combo * 0.07), rate: 0.94 + this.combo * 0.07 });
        }
      }
    }
    if (sq.isPlayer) {
      this.fx.addShake(b.isPlayer ? 13 : 6);
      this.pushToast(b.isPlayer ? "YOU ARE DOWN" : `${b.name} DOWN`, b.isPlayer ? "hold on — the band is coming" : "reboot the core", "#ff6a6a");
      if (b.isPlayer) { audio.play("player-down", { vol: 1 }); audio.duck(0.35, 1.2); this.fx.addFlash(0.4, "#ff5555"); this.hitStop = 0.22; }
    }
    // the loop whips shut where the chassis used to be
    if (sq.alive >= 2 && this.wireLive(sq)) {
      const col = this.teamGlow(sq);
      for (const m of sq.bots) {
        if (!m.alive) continue;
        if (dist2(m.x, m.y, b.x, b.y) > 900 * 900) continue;
        for (let i = 0; i < 7; i++) {
          const k = i / 6;
          const px = b.x + (m.x - b.x) * k, py = b.y + (m.y - b.y) * k;
          const a = Math.atan2(m.y - b.y, m.x - b.x) + Math.PI / 2;
          this.fx.particle({
            x: px, y: py,
            vx: Math.cos(a) * this.rng.range(-90, 90), vy: Math.sin(a) * this.rng.range(-90, 90),
            life: 0.22 + k * 0.12, max: 0.34, size: 12, color: col, tex: "p-spark", drag: 5, grow: -22,
          });
        }
      }
      audio.play("wire-snap", { x: b.x, y: b.y, vol: sq.isPlayer ? 0.5 : 0.2, rate: 1.35 });
    }

    // drop a repair cell
    if (this.rng.chance(0.62)) {
      this.pickups.push({ x: b.x + this.rng.range(-20, 20), y: b.y + this.rng.range(-20, 20), kind: "cell", mod: 0, life: 45, t: 0, vy: 0 });
    }
    if (sq.alive <= 0) this.eliminate(sq, src);
  }

  private eliminate(sq: Squad, src: Squad | null) {
    if (sq.eliminated) return;
    sq.eliminated = true;
    this.squadsAlive--;
    sq.placement = this.squadsAlive + 1;
    const last = sq.bots[sq.bots.length - 1];
    if (src && src !== sq) src.tier++;
    this.pushFeed(`${sq.elite ? "PRIME " : ""}${sq.name} ELIMINATED — ${this.squadsAlive} bands left`, src?.isPlayer ? "#a7f4ff" : "#8fa3b8");
    if (src?.isPlayer) {
      this.pushToast(sq.elite ? "PRIME BAND DOWN" : "BAND WIPED", `${sq.name} — ${this.squadsAlive} left`, sq.elite ? "#3ce0b0" : "#a7f4ff");
      audio.play("squad-wipe", { vol: 0.9 });
      // squads drop a wire mod where they fell; PRIME bands drop two
      const drops = sq.elite ? 2 : 1;
      for (let i = 0; i < drops; i++) {
        this.pickups.push({
          x: last.x + this.rng.range(-40, 40), y: last.y + this.rng.range(-40, 40),
          kind: "mod", mod: this.rng.int(0, MODS.length - 1), life: 120, t: 0, vy: 0,
        });
      }
      if (sq.elite) { this.fx.addFlash(0.25, "#7fffd8"); this.fx.addShake(8); }
    } else {
      audio.play("squad-out", { vol: 0.4 });
      if (this.rng.chance(0.45)) {
        const modIdx = this.rng.int(0, MODS.length - 1);
        this.pickups.push({ x: last.x, y: last.y, kind: "mod", mod: modIdx, life: 75, t: 0, vy: 0 });
      }
    }
    if (sq.isPlayer) this.endGame(false);
    else if (this.squadsAlive === 1 && !this.pSquad.eliminated) this.endGame(true);
  }

  private endGame(won: boolean) {
    if (this.over) return;
    this.over = true;
    this.won = won;
    this.placement = won ? 1 : this.pSquad.placement;
    audio.fadeOutAll(1.2);
    audio.play(won ? "victory" : "defeat", { vol: 1 });
  }

  /* ----------------------------------------------------------------- cores */

  private updateCores(dt: number) {
    for (const b of this.bots) {
      if (b.alive || b.coreTimer <= 0) continue;
      b.coreTimer -= dt;
      if (b.coreTimer <= 0) { b.reboot = 0; continue; }
      // any living squadmate nearby feeds the reboot
      let helpers = 0;
      for (const m of b.squad.bots) {
        if (!m.alive) continue;
        if (dist2(m.x, m.y, b.x, b.y) < CFG.rebootRange * CFG.rebootRange) helpers++;
      }
      if (helpers > 0) {
        b.reboot += dt * (1 + (helpers - 1) * 0.6) / CFG.rebootTime;
        if (this.rng.chance(dt * 20)) {
          const a = this.rng.angle();
          this.fx.particle({
            x: b.x + Math.cos(a) * 30, y: b.y + Math.sin(a) * 30,
            vx: -Math.cos(a) * 90, vy: -Math.sin(a) * 90, life: 0.33, max: 0.33, size: 10,
            color: this.teamGlow(b.squad), tex: "p-glow", grow: -8, drag: 0.4,
          });
        }
        if (b.squad.isPlayer) audio.play("reboot-loop", { x: b.x, y: b.y, vol: 0.2, throttle: 0.24 });
        if (b.reboot >= 1) this.revive(b);
      } else {
        b.reboot = Math.max(0, b.reboot - dt * 0.35);
      }
    }
    this.rebootWarn = this.player.alive ? 0 : Math.max(0, this.player.coreTimer);
  }

  private revive(b: Bot) {
    b.alive = true;
    b.hp = CFG.rebootHp + 28 * (b.squad.mods.plate || 0);
    b.maxHp = CFG.botHp + 28 * (b.squad.mods.plate || 0);
    b.coreTimer = 0;
    b.reboot = 0;
    b.spawnT = 0.8;
    b.squad.alive++;
    this.botsAlive++;
    this.fx.ring(b.x, b.y, 8, 90, 0.45, this.teamGlow(b.squad), 5);
    this.fx.anim("fx-spawn", b.x, b.y, 130, 0.5, 6, { color: this.teamGlow(b.squad) });
    this.fx.sparks(b.x, b.y, 12, this.teamGlow(b.squad), 220, 6);
    if (b.squad.isPlayer) {
      audio.play("reboot-done", { vol: 0.95 });
      this.pushToast(b.isPlayer ? "REBOOTED" : `${b.name} BACK UP`, b.isPlayer ? "the band held the line" : "", "#5affc0");
      if (b.isPlayer) { this.fx.addFlash(0.35, "#8fffd0"); this.fx.addShake(5); }
    } else {
      audio.play("reboot-done", { x: b.x, y: b.y, vol: 0.35 });
    }
  }

  /* --------------------------------------------------------------- pickups */

  private updatePickups(dt: number) {
    const near: Bot[] = this.scratch;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt;
      p.life -= dt;
      if (p.life <= 0) {
        if (p.kind === "surge") { this.surgeActive = false; this.pushFeed("SURGE CELL BURNED OUT", "#5c7285"); }
        this.pickups.splice(i, 1);
        continue;
      }
      this.grid.query(p.x - 34, p.y - 34, p.x + 34, p.y + 34, near);
      for (const b of near) {
        if (!b.alive) continue;
        if (dist2(b.x, b.y, p.x, p.y) > 34 * 34) continue;
        if (p.kind === "cell") {
          if (b.hp >= b.maxHp - 1) continue;
          b.hp = Math.min(b.maxHp, b.hp + 34);
          this.fx.ring(p.x, p.y, 6, 40, 0.3, "#5affc0", 3);
          this.fx.sparks(p.x, p.y, 6, "#5affc0", 130, 4);
          audio.play("pickup-cell", { x: p.x, y: p.y, vol: b.squad.isPlayer ? 0.6 : 0.22 });
          if (b.squad.isPlayer) this.fx.text(p.x, p.y - 20, "+34", "#5affc0", 15, 0.8);
          this.pickups.splice(i, 1);
          break;
        } else if (p.kind === "surge") {
          const sq = b.squad;
          sq.surge = CFG.surgeTime;
          sq.energy = CFG.wireEnergyMax;
          sq.brownout = 0;
          this.surgeActive = false;
          this.fx.ring(p.x, p.y, 10, 190, 0.6, "#ffffff", 6);
          psys.play(this.fx, "mod", p.x, p.y, { scale: 1.8, tint: "#ffffff" });
          if (sq.isPlayer) {
            this.pushToast("SURGE", `${CFG.surgeTime}s of free wire`, "#ffffff");
            audio.play("surge-take", { vol: 1 });
            this.fx.addFlash(0.3, "#ffffff");
            this.fx.addShake(7);
          } else {
            this.pushFeed(`${sq.name} TOOK THE SURGE CELL`, "#ffd0a0");
            audio.play("wire-online", { x: p.x, y: p.y, vol: 0.45 });
          }
          this.pickups.splice(i, 1);
          break;
        } else {
          if (!b.squad.isPlayer) continue;
          const m = MODS[p.mod];
          b.squad.mods[m.key] = (b.squad.mods[m.key] || 0) + 1;
          if (m.key === "plate") for (const q of b.squad.bots) { q.maxHp += 28; q.hp += 28; }
          this.pushToast(m.name, m.blurb, m.color, m.icon);
          this.pushFeed(`WIRE MOD — ${m.name}`, m.color);
          audio.play("pickup-mod", { vol: 0.95 });
          this.fx.ring(p.x, p.y, 8, 120, 0.5, m.color, 4);
          psys.play(this.fx, "mod", p.x, p.y, { scale: 1.1, tint: m.color });
          this.fx.addFlash(0.16, m.color);
          this.pickups.splice(i, 1);
          break;
        }
      }
    }
  }

  /* -------------------------------------------------------------------- AI */

  private thinkAI(sq: Squad, dt: number) {
    const ai = sq.ai;
    ai.think -= dt;
    const anchor = this.anchorBot(sq);
    const ax = anchor.x, ay = anchor.y;
    const z = this.zone;

    if (ai.think <= 0) {
      ai.think = this.rng.range(0.55, 1.15);
      const D = DIFFICULTIES[this.difficulty];
      // do we need to get into the ring?
      const distZone = Math.hypot(ax - z.cx, ay - z.cy);
      const safeR = z.stage < 0 ? CFG.arenaRadius : (z.phase === 0 ? z.r : z.target);
      const outside = distZone > safeR - 220;

      // downed squadmate?
      let hasCore = false;
      for (const b of sq.bots) if (!b.alive && b.coreTimer > 2) hasCore = true;

      // nearest rival squad — but only a couple of bands may gang up on the
      // player at once, so a good run is never ended by an unwinnable pile-on
      const maxOnPlayer = this.difficulty >= 2 ? 3 : 2;
      let onPlayer = 0;
      for (const o of this.squads) {
        if (o.eliminated || o.isPlayer || o === sq) continue;
        if (o.ai.targetSquad === this.pSquad && o.ai.state === AI_HUNT) onPlayer++;
      }
      let best: Squad | null = null, bd = Infinity;
      for (const o of this.squads) {
        if (o === sq || o.eliminated) continue;
        if (o.isPlayer && (this.time < 32 || (onPlayer >= maxOnPlayer && this.squadsAlive > 4))) continue;
        const d = dist2(ax, ay, this.anchorX(o), this.anchorY(o));
        if (d < bd) { bd = d; best = o; }
      }
      const nearD = Math.sqrt(bd);
      const hpFrac = this.squadHp(sq);

      // Bands prowl before they commit: the yard takes a minute to boil over.
      const warmup = clamp(0.14 + this.time / 260, 0.14, 1);
      const hunt = 1250 * ai.aggression * D.aggro * warmup;
      const surge = this.surgeCell();
      const surgeD = surge ? Math.hypot(surge.x - ax, surge.y - ay) : Infinity;
      if (outside) ai.state = AI_ZONE;
      else if (surge && surgeD < 1500 && hpFrac > 0.45) { ai.state = AI_LOOT; ai.wanderX = surge.x; ai.wanderY = surge.y; }
      else if (hasCore && nearD > 420) ai.state = AI_RESCUE;
      else if (hpFrac < 0.42 && nearD < 800 && this.rng.chance(0.7)) ai.state = AI_RETREAT;
      else if (best && nearD < hunt) { ai.state = AI_HUNT; ai.targetSquad = best; }
      else if (this.squadsAlive < 8 && best) { ai.state = AI_HUNT; ai.targetSquad = best; }
      else ai.state = AI_ROAM;

      if (ai.state === AI_ROAM) {
        // prowl locally rather than sprinting across the whole yard
        const a = this.rng.angle();
        const rr = this.rng.range(420, 1150);
        ai.wanderX = ax + Math.cos(a) * rr;
        ai.wanderY = ay + Math.sin(a) * rr;
      }
      // formation choice by style + situation
      if (ai.state === AI_HUNT && nearD < 520) sq.formation = ai.style === 2 ? 2 : 0;
      else if (ai.state === AI_HUNT) sq.formation = ai.style === 1 ? 1 : 0;
      else if (ai.state === AI_RETREAT) sq.formation = 2;
      else sq.formation = ai.style === 1 ? 1 : 0;
      sq.radius = clamp(120 + ai.aggression * 45 + (sq.formation === 1 ? -20 : 0), CFG.radiusMin, CFG.radiusMax);
    }

    // steering target for the acting leader
    let tx = ai.wanderX, ty = ai.wanderY;
    let aimAt: { x: number; y: number } | null = null;
    switch (ai.state) {
      case AI_ZONE: {
        const a = Math.atan2(z.cy - ay, z.cx - ax);
        const safeR = z.phase === 0 ? z.r : z.target;
        tx = z.cx - Math.cos(a) * Math.max(0, safeR * 0.62);
        ty = z.cy - Math.sin(a) * Math.max(0, safeR * 0.62);
        break;
      }
      case AI_LOOT: {
        const surge = this.surgeCell();
        if (surge) { tx = surge.x; ty = surge.y; } else ai.state = AI_ROAM;
        break;
      }
      case AI_RESCUE: {
        for (const b of sq.bots) if (!b.alive && b.coreTimer > 0) { tx = b.x; ty = b.y; break; }
        break;
      }
      case AI_RETREAT: {
        const o = ai.targetSquad;
        if (o) {
          const a = Math.atan2(ay - this.anchorY(o), ax - this.anchorX(o));
          tx = ax + Math.cos(a) * 600; ty = ay + Math.sin(a) * 600;
          aimAt = { x: this.anchorX(o), y: this.anchorY(o) };
        }
        break;
      }
      case AI_HUNT: {
        const o = ai.targetSquad;
        if (o && !o.eliminated) {
          const ox = this.anchorX(o), oy = this.anchorY(o);
          const d = Math.hypot(ox - ax, oy - ay);
          const a = Math.atan2(oy - ay, ox - ax);
          // brawlers drive the loop over them; shooters hold a firing line
          const want = ai.style === 2 ? 330 : (sq.formation === 2 ? 240 : 40);
          tx = ox - Math.cos(a) * want; ty = oy - Math.sin(a) * want;
          aimAt = { x: ox, y: oy };
          ai.spinWant = d < sq.radius * 2.4 ? 1 : 0;
          if (d < sq.radius * 1.2 && sq.cinchCharge >= CFG.cinchChargeMax && this.rng.chance(0.30)) this.tryCinch(sq);
        } else ai.state = AI_ROAM;
        break;
      }
      default: ai.spinWant = 0;
    }
    if (ai.state !== AI_HUNT) ai.spinWant = 0;

    // keep inside the ring at all times
    const dz = Math.hypot(tx - z.cx, ty - z.cy);
    const safeR = (z.stage < 0 ? CFG.arenaRadius : (z.phase === 0 ? z.r : z.target)) - 160;
    if (dz > safeR && safeR > 60) {
      const k = safeR / dz;
      tx = z.cx + (tx - z.cx) * k;
      ty = z.cy + (ty - z.cy) * k;
    }

    const aimTarget = aimAt ?? { x: tx, y: ty };
    const wantAng = Math.atan2(aimTarget.y - ay, aimTarget.x - ax);
    sq.aimAng = angleLerp(sq.aimAng, wantAng, 1 - Math.exp(-5 * dt));

    // move the acting leader
    const dx = tx - ax, dy = ty - ay;
    const d = Math.hypot(dx, dy);
    const spd = this.botSpeed(anchor) * FORMATIONS[sq.formation].speed;
    const want = d > 20 ? Math.min(spd, d * 2.4) : 0;
    if (anchor.alive) {
      anchor.sx = ax + (d > 0.01 ? dx / d : 0) * want;
      anchor.sy = ay + (d > 0.01 ? dy / d : 0) * want;
      const nx = d > 0.01 ? dx / d : 0, ny = d > 0.01 ? dy / d : 0;
      anchor.vx = approach(anchor.vx, nx * want, 9, dt);
      anchor.vy = approach(anchor.vy, ny * want, 9, dt);
    }
  }

  squadHp(sq: Squad) {
    let t = 0, m = 0;
    for (const b of sq.bots) { m += b.maxHp; t += b.alive ? b.hp : 0; }
    return m > 0 ? t / m : 0;
  }

  /* ------------------------------------------------------------------- ui */

  teamMain(sq: Squad) { return TEAM[sq.color].main; }
  teamGlow(sq: Squad) { return TEAM[sq.color].glow; }

  pushFeed(text: string, color: string) {
    this.feed.unshift({ text, color, t: 0 });
    if (this.feed.length > 6) this.feed.pop();
  }
  pushToast(text: string, sub: string, color: string, icon?: string) {
    this.toasts.unshift({ text, sub, t: 0, color, icon });
    if (this.toasts.length > 3) this.toasts.pop();
  }
  private updateFeed(dt: number) {
    for (let i = this.feed.length - 1; i >= 0; i--) {
      this.feed[i].t += dt;
      if (this.feed[i].t > 7) this.feed.splice(i, 1);
    }
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].t += dt;
      if (this.toasts[i].t > 2.9) this.toasts.splice(i, 1);
    }
  }

  /** One-shot contextual coaching so the first match teaches itself. */
  private tip(key: string, text: string, sub: string, color = "#ffe066") {
    if (this.tipsFired.has(key)) return;
    this.tipsFired.add(key);
    this.pushToast(text, sub, color);
    audio.play("ui-move", { vol: 0.5 });
  }

  private updateTips() {
    const sq = this.pSquad;
    if (this.time > 4) this.tip("spin", "HOLD LEFT MOUSE", "spin the band — the wires do the cutting");
    if (this.threat > 0 && this.time > 6) this.tip("mark", "RIGHT CLICK A RIVAL", "your band focuses fire on it");
    if (sq.cinchCharge >= CFG.cinchChargeMax) this.tip("cinch", "CINCH READY — SPACE", "trap rivals inside the loop first", "#a7f4ff");
    if (sq.energy < 25) this.tip("energy", "WIRE ENERGY LOW", "let go and it spools back up", "#ffb03c");
    for (const b of sq.bots) if (!b.alive && b.coreTimer > 0 && !b.isPlayer) {
      this.tip("core", `${b.name} EJECTED A CORE`, "drive onto it to reboot them", "#5affc0");
    }
    if (this.zone.stage === 0 && this.zone.phase === 1) {
      this.tip("zone", "THE COLLAPSE IS CLOSING", "stay inside the ring", "#ff8a3c");
    }
  }

  private computeThreat() {
    let n = 0;
    const px = this.anchorX(this.pSquad), py = this.anchorY(this.pSquad);
    for (const b of this.bots) {
      if (!b.alive || b.squad.isPlayer) continue;
      if (dist2(b.x, b.y, px, py) < 1000 * 1000) n++;
    }
    this.threat = n;
    // a PRIME band coming into range announces itself once
    for (const sq of this.squads) {
      if (!sq.elite || sq.eliminated || this.primeSeen.has(sq.id)) continue;
      if (dist2(this.anchorX(sq), this.anchorY(sq), px, py) > 900 * 900) continue;
      this.primeSeen.add(sq.id);
      this.pushToast(`PRIME ${sq.name}`, "heavier hulls — two mods if you take them", "#7fffd8");
      audio.play("prime-near", { vol: 0.8 });
    }
  }
}

import { TEAM_COLORS as TEAM } from "./config";
