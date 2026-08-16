/* Authors the game's particle effects with `particle-2d`.
 * Each effect is exported as a declarative system.json which the game plays back
 * through its own interpreter (src/game/psys.ts). Run once; the JSON is committed. */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const OUT = path.resolve("src/assets/fx");
const WORK = path.resolve(".artwork/fx");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });

const cmds = [];

function effect(name, w, h, durationMs, build) {
  const cfg = path.join(WORK, `${name}.cfg.json`);
  fs.writeFileSync(cfg, JSON.stringify({
    width: w, height: h, duration_ms: durationMs, fps: 60,
    log: path.join(WORK, `${name}.actions.json`),
    preview: path.join(WORK, `${name}.gif`),
    system: path.join(OUT, `${name}.json`),
  }));
  const push = (s) => cmds.push(`particle-2d --config ${cfg} ${s}`);
  push("init");
  const api = {
    emitter: (n, o) => push(`add-emitter --name ${n} --shape ${o.shape || "point"} --x ${o.x} --y ${o.y}` +
      ` --lifetime ${o.life} --speed ${o.speed}` +
      (o.radius !== undefined ? ` --radius ${o.radius}` : "") +
      (o.sizeX !== undefined ? ` --size-x ${o.sizeX} --size-y ${o.sizeY}` : "") +
      (o.rate !== undefined ? ` --rate ${o.rate}` : "") +
      (o.burst !== undefined ? ` --burst ${o.burst} --at ${o.at ?? 0}` : "") +
      (o.lifeSpread !== undefined ? ` --lifetime-spread ${o.lifeSpread}` : "") +
      (o.speedSpread !== undefined ? ` --speed-spread ${o.speedSpread}` : "") +
      (o.dir ? ` --dir-x ${o.dir[0]} --dir-y ${o.dir[1]}` : "") +
      (o.cone !== undefined ? ` --cone-angle ${o.cone}` : "") +
      (o.seed !== undefined ? ` --seed ${o.seed}` : "")),
    forces: (n, o) => push(`set-forces` + (n ? ` --emitter ${n}` : "") +
      (o.gravity !== undefined ? ` --gravity ${o.gravity}` : "") +
      (o.gravityDir ? ` --gravity-dir ${o.gravityDir}` : "") +
      (o.drag !== undefined ? ` --drag ${o.drag}` : "") +
      (o.radial !== undefined ? ` --radial ${o.radial}` : "") +
      (o.vortex !== undefined ? ` --vortex ${o.vortex}` : "") +
      (o.turbulence ? ` --turbulence ${o.turbulence}` : "") +
      (o.wind ? ` --wind ${o.wind}` : "")),
    particle: (n, o) => push(`set-particle --emitter ${n}` +
      ` --size-curve ${o.sizeCurve || "linear"} --size-from ${o.sizeFrom} --size-to ${o.sizeTo}` +
      ` --opacity-curve ${o.opacityCurve || "linear"} --opacity-from ${o.opacityFrom ?? 1} --opacity-to ${o.opacityTo ?? 0}` +
      (o.colors ? ` --color-gradient '${o.colors.join(",")}'` : "") +
      (o.rotation !== undefined ? ` --rotation ${o.rotation}` : "") +
      (o.stretch !== undefined ? ` --stretch ${o.stretch}` : "") +
      (o.sprite ? ` --sprite ${o.sprite}` : "")),
    sub: (parent, on, child) => push(`add-subemitter --parent ${parent} --on ${on} --emitter ${child}`),
    loop: (v) => push(`set-timeline --loop ${v}`),
  };
  build(api);
  push("render");
}

/* -------------------------------------------------------------- chassis kill */

effect("boom", 256, 256, 1200, (a) => {
  a.emitter("core", { x: 128, y: 128, life: 420, speed: 30, burst: 1, at: 0, cone: 360, seed: 11 });
  a.particle("core", {
    sizeCurve: "ease-out", sizeFrom: 44, sizeTo: 150, opacityCurve: "ease-out", opacityFrom: 1, opacityTo: 0,
    colors: ["#ffffff", "#ffe6a8", "#ff9a3c"], sprite: "glow",
  });
  a.emitter("fire", { x: 128, y: 128, life: 420, lifeSpread: 160, speed: 300, speedSpread: 170, burst: 22, at: 0, cone: 360, seed: 23 });
  a.forces("fire", { drag: 3.4, radial: 60, turbulence: "50,0.02" });
  a.particle("fire", {
    sizeCurve: "ease-out", sizeFrom: 26, sizeTo: 4, opacityFrom: 1, opacityTo: 0,
    colors: ["#ffffff", "#ffcf6a", "#ff5a24", "#7a1e0a"], stretch: 2.4, sprite: "spark",
  });
  a.emitter("shards", { x: 128, y: 128, life: 900, lifeSpread: 260, speed: 250, speedSpread: 140, burst: 9, at: 0, cone: 360, seed: 37 });
  a.forces("shards", { drag: 1.5 });
  a.particle("shards", {
    sizeCurve: "linear", sizeFrom: 15, sizeTo: 9, opacityCurve: "ease-in", opacityFrom: 1, opacityTo: 0,
    colors: ["#dfe9f4", "#8fa3ba"], rotation: 620, sprite: "shard",
  });
  a.emitter("smoke", { x: 128, y: 128, life: 1000, lifeSpread: 300, speed: 70, speedSpread: 45, burst: 8, at: 40, cone: 360, seed: 51 });
  a.forces("smoke", { drag: 1.1, turbulence: "26,0.012" });
  a.particle("smoke", {
    sizeCurve: "ease-out", sizeFrom: 20, sizeTo: 74, opacityCurve: "ease-out", opacityFrom: 0.55, opacityTo: 0,
    colors: ["#5d6c80", "#28313e"], sprite: "smoke",
  });
  a.sub("fire", "death", "smoke");
  a.loop("false");
});

/* --------------------------------------------------------------- cinch snap */

effect("cinch", 512, 512, 1100, (a) => {
  a.emitter("gather", { shape: "disc", x: 256, y: 256, radius: 150, life: 300, speed: 10, burst: 46, at: 0, cone: 360, seed: 7 });
  a.forces("gather", { radial: -640, drag: 0.6 });
  a.particle("gather", {
    sizeCurve: "ease-in", sizeFrom: 9, sizeTo: 22, opacityCurve: "ease-in", opacityFrom: 0.2, opacityTo: 1,
    colors: ["#5fe6ff", "#c8fbff", "#ffffff"], stretch: 2.6, sprite: "spark",
  });
  a.emitter("flash", { x: 256, y: 256, life: 320, speed: 8, burst: 1, at: 300, cone: 360, seed: 13 });
  a.particle("flash", {
    sizeCurve: "ease-out", sizeFrom: 30, sizeTo: 230, opacityCurve: "ease-out", opacityFrom: 1, opacityTo: 0,
    colors: ["#ffffff", "#a7f4ff", "#1d6f92"], sprite: "glow",
  });
  a.emitter("shock", { x: 256, y: 256, life: 620, lifeSpread: 180, speed: 470, speedSpread: 190, burst: 34, at: 300, cone: 360, seed: 19 });
  a.forces("shock", { drag: 2.6 });
  a.particle("shock", {
    sizeCurve: "ease-out", sizeFrom: 19, sizeTo: 2, opacityFrom: 1, opacityTo: 0,
    colors: ["#ffffff", "#8fe8ff", "#2f7f9e"], stretch: 3.0, sprite: "spark",
  });
  a.loop("false");
});

/* ------------------------------------------------------------- mod pickup */

effect("mod", 192, 192, 1100, (a) => {
  a.emitter("motes", { shape: "disc", x: 96, y: 96, radius: 34, life: 800, lifeSpread: 240, speed: 60, speedSpread: 40, burst: 20, at: 0, cone: 360, seed: 5 });
  a.forces("motes", { drag: 1.9, vortex: 150, gravity: -40, gravityDir: "0,-1" });
  a.particle("motes", {
    sizeCurve: "ease-out", sizeFrom: 13, sizeTo: 2, opacityCurve: "ease-out", opacityFrom: 1, opacityTo: 0,
    colors: ["#ffffff", "#bff0ff", "#3f9fd0"], sprite: "glow",
  });
  a.emitter("pop", { x: 96, y: 96, life: 380, speed: 12, burst: 1, at: 0, cone: 360, seed: 9 });
  a.particle("pop", {
    sizeCurve: "ease-out", sizeFrom: 22, sizeTo: 130, opacityCurve: "ease-out", opacityFrom: 0.9, opacityTo: 0,
    colors: ["#ffffff", "#8fd8ff"], sprite: "glow",
  });
  a.loop("false");
});

/* ------------------------------------------------------------- wire clash */

effect("clash", 128, 128, 520, (a) => {
  a.emitter("sparks", { x: 64, y: 64, life: 300, lifeSpread: 130, speed: 340, speedSpread: 190, burst: 14, at: 0, cone: 360, seed: 3 });
  a.forces("sparks", { drag: 4.2, gravity: 120, gravityDir: "0,1" });
  a.particle("sparks", {
    sizeCurve: "ease-out", sizeFrom: 10, sizeTo: 1, opacityFrom: 1, opacityTo: 0,
    colors: ["#ffffff", "#ffe9a8", "#ff9a3c"], stretch: 2.6, sprite: "spark",
  });
  a.emitter("pop", { x: 64, y: 64, life: 200, speed: 6, burst: 1, at: 0, cone: 360, seed: 17 });
  a.particle("pop", {
    sizeCurve: "ease-out", sizeFrom: 14, sizeTo: 62, opacityCurve: "ease-out", opacityFrom: 0.95, opacityTo: 0,
    colors: ["#ffffff", "#ffd9a0"], sprite: "glow",
  });
  a.loop("false");
});

/* ------------------------------------------------------------ drop landing */

effect("land", 256, 256, 900, (a) => {
  a.emitter("dust", { shape: "disc", x: 128, y: 128, radius: 22, life: 620, lifeSpread: 200, speed: 190, speedSpread: 90, burst: 18, at: 0, cone: 360, seed: 29 });
  a.forces("dust", { drag: 2.9, turbulence: "22,0.02" });
  a.particle("dust", {
    sizeCurve: "ease-out", sizeFrom: 16, sizeTo: 56, opacityCurve: "ease-out", opacityFrom: 0.6, opacityTo: 0,
    colors: ["#7b8ea6", "#2a3441"], sprite: "smoke",
  });
  a.emitter("flare", { x: 128, y: 128, life: 340, speed: 6, burst: 1, at: 0, cone: 360, seed: 31 });
  a.particle("flare", {
    sizeCurve: "ease-out", sizeFrom: 26, sizeTo: 120, opacityCurve: "ease-out", opacityFrom: 0.9, opacityTo: 0,
    colors: ["#ffffff", "#7fdcff"], sprite: "glow",
  });
  a.loop("false");
});

fs.writeFileSync(path.join(WORK, "build.sh"), "set -e\n" + cmds.join("\n") + "\n");
console.log(`running ${cmds.length} particle operations…`);
execSync(`bash ${path.join(WORK, "build.sh")}`, { stdio: ["ignore", "ignore", "inherit"] });
console.log("fx done →", OUT);
