import { CFG, FormationId } from "./config";

export interface Bot {
  id: number;
  squad: Squad;
  slot: number;
  name: string;
  x: number; y: number;
  vx: number; vy: number;
  ang: number;
  hp: number; maxHp: number;
  alive: boolean;
  /** counts down while destroyed; the core is recoverable until it hits 0 */
  coreTimer: number;
  reboot: number;
  fireCd: number;
  target: Bot | null;
  hitFlash: number;
  muzzle: number;
  lastHurt: number;
  kills: number;
  isPlayer: boolean;
  wobble: number;
  /** 1 while inside a rival's closed loop; decays out */
  snared: number;
  snaredBy: number;
  spawnT: number;
  /** 1 while still falling into the yard, 0 once landed */
  drop: number;
  dropDelay: number;
  /** cached desired position for formation slots */
  sx: number; sy: number;
}

export interface Squad {
  id: number;
  name: string;
  color: number;
  bots: Bot[];
  isPlayer: boolean;
  alive: number;
  eliminated: boolean;
  placement: number;
  kills: number;
  tier: number;
  elite: boolean;

  formation: FormationId;
  radius: number;
  aimAng: number;
  energy: number;
  energyDelay: number;
  brownout: number;
  spin: number;        // 0..1 blend of active spin
  spinPhase: number;
  cinchState: 0 | 1 | 2 | 3; // idle, in, hold, out
  cinchT: number;
  cinchCharge: number;
  cinchScale: number;

  boost: number;
  boostCd: number;

  mods: Record<string, number>;
  markX: number; markY: number; markT: number;
  markTarget: Bot | null;
  /** seconds of SURGE left: free wire energy and a hotter cut */
  surge: number;

  // wire ring: indices into bots of the live cycle
  ring: Bot[];
  /** cached loop segments, rebuilt once per step */
  segs: [Bot, Bot][];
  wireHot: number[];   // per-segment heat for rendering

  // ai
  ai: {
    state: number;
    think: number;
    targetSquad: Squad | null;
    wanderX: number; wanderY: number;
    aggression: number;
    style: number;
    spinWant: number;
  };
}

export interface Bullet {
  x: number; y: number; vx: number; vy: number;
  life: number; dmg: number; squad: number; friendly: boolean; hue: number;
  active: boolean;
}

export interface Pickup {
  x: number; y: number; kind: "mod" | "cell" | "surge"; mod: number; life: number; t: number; vy: number;
}

export interface GroundDecal { x: number; y: number; rot: number; size: number; tex: string; alpha: number; }

export interface Pylon { x: number; y: number; r: number; kind: number; ang: number; }

export function makeBot(id: number, squad: Squad, slot: number, name: string, x: number, y: number): Bot {
  return {
    id, squad, slot, name, x, y, vx: 0, vy: 0, ang: 0,
    hp: CFG.botHp, maxHp: CFG.botHp, alive: true, coreTimer: 0, reboot: 0,
    fireCd: Math.random() * 1.5, target: null, hitFlash: 0, muzzle: 0, lastHurt: 99,
    kills: 0, isPlayer: false, wobble: Math.random() * 10, snared: 0, snaredBy: -1, spawnT: 0, drop: 1, dropDelay: 0, sx: x, sy: y,
  };
}
