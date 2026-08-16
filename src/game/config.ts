export const CFG = {
  arenaRadius: 4000,
  squads: 32,
  squadSize: 4,

  botRadius: 15,
  botHp: 146,
  botRegen: 4.6,
  botRegenDelay: 5.0,

  playerSpeed: 248,
  allySpeedMul: 1.55,
  enemySpeed: 208,

  boostMul: 1.95,
  boostTime: 0.42,
  boostCd: 2.1,

  // Wire
  radiusMin: 72,
  radiusMax: 250,
  radiusDefault: 138,
  radiusRate: 190,
  wireDps: 33,
  playerWireMul: 1.44,
  wireThickness: 11,
  wireMaxLen: 560,     // past this a filament is strained: it neither cuts nor blocks
  wireEnergyMax: 100,
  wireRegen: 9.5,
  wireRegenDelay: 0.55,
  wireHitCost: 2.4,        // energy per second while a wire is cutting a bot
  wireClashCost: 13,       // energy per second while two wires are crossed
  wireBulletCost: 3.4,     // energy per bullet absorbed
  brownoutTime: 3.4,
  spinCost: 15,
  spinTangential: 330,     // u/s the slots travel while spinning; rate follows from the span
  spinRateMax: 3.4,        // rad/s ceiling for very tight bands
  spinDamageMul: 1.85,
  knockback: 260,
  snareDpsMul: 0.42,       // damage per second inside an enemy loop, as a share of wire dps
  snareSlow: 0.72,         // speed multiplier while snared

  // Cinch
  cinchCost: 34,
  cinchChargeMax: 100,
  cinchChargePerDamage: 0.155,
  cinchDamage: 145,
  cinchIn: 0.30,
  cinchHold: 0.12,
  cinchOut: 0.55,

  // Guns
  allyDps: 20.5,
  allyFireRate: 2.4,
  allyRange: 545,
  allyBulletDmg: 9.4,
  enemyFireRate: 0.95,
  enemyRange: 560,
  enemyBulletDmg: 7.4,
  bulletSpeed: 690,
  bulletSpread: 0.075,

  // Reboot cores
  coreLife: 26,
  rebootTime: 2.0,
  rebootRange: 62,
  rebootHp: 62,

  // Zone
  zoneStages: [
    { r: 2450, hold: 41, shrink: 32, dps: 4 },
    { r: 1820, hold: 37, shrink: 29, dps: 7 },
    { r: 1310, hold: 32, shrink: 27, dps: 11 },
    { r: 900, hold: 27, shrink: 24, dps: 16 },
    { r: 600, hold: 22, shrink: 21, dps: 22 },
    { r: 380, hold: 18, shrink: 17, dps: 30 },
    { r: 210, hold: 15, shrink: 15, dps: 40 },
    { r: 95, hold: 12, shrink: 12, dps: 55 },
    { r: 40, hold: 1219, shrink: 10, dps: 75 },
  ],
  zonePrep: 12,
  introTime: 3.0,
  surgeFirst: 62,
  surgeEvery: 74,
  surgeTime: 13,
  surgeDmg: 1.3,
  surgeLife: 38,
  dropFall: 1.15,

  bulletLodRange: 2100,
  lodHitChance: 0.14,
  maxBullets: 900,
};

export type FormationId = 0 | 1 | 2;
export const FORMATIONS = [
  { id: 0, name: "RING",  a: 1.0,  b: 1.0,  desc: "encircle", speed: 1.0,  block: 1.0, dmg: 1.0 },
  { id: 1, name: "LANCE", a: 1.85, b: 0.38, desc: "pierce",   speed: 1.09, block: 0.7, dmg: 1.14 },
  { id: 2, name: "GUARD", a: 0.60, b: 1.32, desc: "shield",   speed: 0.93, block: 1.9, dmg: 0.92 },
] as const;

export interface ModDef {
  key: string; name: string; blurb: string; icon: string; color: string;
}

export const MODS: ModDef[] = [
  { key: "barb",    name: "BARBWIRE",       blurb: "+35% wire damage",              icon: "mod-barb",    color: "#ff5d7a" },
  { key: "super",   name: "SUPERCONDUCTOR", blurb: "+55% wire energy regen",        icon: "mod-super",   color: "#6fe4ff" },
  { key: "long",    name: "LONGWIRE",       blurb: "+30% max band radius",          icon: "mod-long",    color: "#9dff6f" },
  { key: "kinetic", name: "KINETIC COIL",   blurb: "+130% wire knockback",          icon: "mod-kinetic", color: "#ffc44d" },
  { key: "reflect", name: "REFLECTOR",      blurb: "absorbed shots fire back",      icon: "mod-reflect", color: "#c58bff" },
  { key: "spool",   name: "OVERSPOOL",      blurb: "+60% cinch charge rate",        icon: "mod-spool",   color: "#ff9a3c" },
  { key: "plate",   name: "PLATING",        blurb: "+28 hull for the whole band",   icon: "mod-plate",   color: "#8fb6d6" },
  { key: "servo",   name: "SERVOS",         blurb: "+13% band speed",               icon: "mod-servo",   color: "#5affc0" },
  { key: "repeat",  name: "REPEATER",       blurb: "+35% ally fire rate",           icon: "mod-repeat",  color: "#ffe066" },
  { key: "siphon",  name: "SIPHON",         blurb: "wire damage repairs your band", icon: "mod-siphon",  color: "#ff6fd8" },
  { key: "snare",   name: "SNARE FIELD",    blurb: "the loop's inside bites harder", icon: "mod-snare",   color: "#7cf2ff" },
  { key: "flash",   name: "FLASHOVER",      blurb: "wire kills detonate",            icon: "mod-flash",   color: "#ff8a3c" },
  { key: "harm",    name: "HARMONIC",       blurb: "you win wire-on-wire clashes",   icon: "mod-harm",    color: "#a0ffd0" },
  { key: "ghost",   name: "GHOSTWIRE",      blurb: "wire reboots fast and full",     icon: "mod-ghost",   color: "#cbb6ff" },
];

export const TEAM_COLORS = [
  { key: "player", main: "#5fe6ff", glow: "#a7f4ff", dark: "#0d3a52", sprite: "bot-cyan" },
  { key: "rose",   main: "#ff5f8f", glow: "#ffb3c9", dark: "#4a0f24", sprite: "bot-rose" },
  { key: "amber",  main: "#ffa63c", glow: "#ffd79a", dark: "#4a2a08", sprite: "bot-amber" },
  { key: "lime",   main: "#9bf24d", glow: "#d5ffa8", dark: "#26440d", sprite: "bot-lime" },
  { key: "violet", main: "#b76bff", glow: "#dcbcff", dark: "#320f4d", sprite: "bot-violet" },
  { key: "teal",   main: "#3ce0b0", glow: "#a5ffe6", dark: "#0b4438", sprite: "bot-teal" },
];

export const DIFFICULTIES = [
  { key: "scrap",   name: "SCRAPYARD",   blurb: "rivals are sloppy",       dmgMul: 0.62, accMul: 0.66, aggro: 0.84 },
  { key: "live",    name: "LIVE WIRE",   blurb: "the intended tension",    dmgMul: 1.12, accMul: 1.02, aggro: 1.0 },
  { key: "arc",     name: "ARC FLASH",   blurb: "rivals hunt in packs",    dmgMul: 1.24, accMul: 1.10, aggro: 1.14 },
];

export const SQUAD_NAMES = [
  "VOLT", "HUSK", "KILN", "ONYX", "PIKE", "RUST", "SABLE", "TALON", "UMBER", "VEX",
  "WRAITH", "YARROW", "ZINC", "ASHEN", "BRASS", "CINDER", "DRAKE", "EMBER", "FLINT", "GRIST",
  "HALIDE", "IRIDIUM", "JOLT", "KOBALT", "LATHE", "MORDANT", "NICKEL", "OCHRE", "PLUMB", "QUARTZ",
  "RIVET", "SLAG",
];

export const PRIME_NAMES = ["OBSIDIAN", "TITAN", "VANTA", "MERIDIAN", "KESTREL"];

export const HEAVY_SLOT = 1;
export const HEAVY_HP = 1.22;
export const HEAVY_SPEED = 0.94;

export const ALLY_NAMES = ["PIP", "GRAM", "NOX"];
