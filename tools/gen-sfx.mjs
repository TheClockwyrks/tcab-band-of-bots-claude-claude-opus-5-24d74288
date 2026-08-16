/* Synthesises every sound effect into src/assets/sfx with `sfx-synth`.
 * Run once during authoring; the .wav files are committed. */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const OUT = path.resolve("src/assets/sfx");
const WORK = path.resolve(".artwork/sfx");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });

const cmds = [];
let seedN = 11;

function sfx(name, ms, build) {
  const cfg = path.join(WORK, `${name}.cfg.json`);
  fs.writeFileSync(cfg, JSON.stringify({
    sample_rate: 22050, channels: "mono", max_duration_ms: ms, seed: (seedN = (seedN * 7 + 13) % 9973),
    log: path.join(WORK, `${name}.log.json`),
    preview: path.join(WORK, `${name}.png`),
    wav: path.join(OUT, `${name}.wav`),
  }));
  cmds.push(`sfx-synth --config ${cfg} init`);
  const push = (s) => cmds.push(`sfx-synth --config ${cfg} ${s}`);
  const api = {
    voice: (n, wave, o = {}) => push(`add-voice --name ${n} --wave ${wave} --dur ${o.dur ?? 200}` +
      (o.freq !== undefined ? ` --freq ${o.freq}` : "") +
      (o.gain !== undefined ? ` --gain ${o.gain}` : "") +
      (o.start !== undefined ? ` --start ${o.start}` : "") +
      (o.pan !== undefined ? ` --pan ${o.pan}` : "")),
    env: (n, o) => push(`set-envelope --voice ${n}` + (o.env ? ` --env ${o.env}` :
      ` --attack ${o.a ?? 1} --decay ${o.d ?? 60} --sustain ${o.s ?? 0.2} --release ${o.r ?? 80}`)),
    pitch: (n, to, over) => push(`set-pitch --voice ${n} --slide-to ${to} --over ${over}`),
    fm: (n, o) => push(`add-fm --voice ${n} --modulator ${o.mod} --index ${o.index}`),
    filter: (n, o) => push(`add-filter --voice ${n} --type ${o.type} --cutoff ${o.cutoff}` +
      (o.to ? ` --sweep-to ${o.to} --over ${o.over ?? 150}` : "") + (o.q ? ` --resonance ${o.q}` : "")),
    busFilter: (o) => push(`add-filter --bus master --type ${o.type} --cutoff ${o.cutoff}` + (o.q ? ` --resonance ${o.q}` : "")),
    dist: (n, amt) => push(`add-distortion --voice ${n} --drive ${amt}`),
    crush: (n, o) => push(`add-bitcrush --voice ${n} --bits ${o.bits} --rate ${o.rate}`),
    ring: (n, freq) => push(`add-ringmod --voice ${n} --freq ${freq}`),
    vib: (n, rate, depth) => push(`add-vibrato --voice ${n} --rate ${rate} --depth ${depth}`),
    arp: (n, depth, rate) => push(`add-arpeggio --voice ${n} --depth ${depth} --rate ${rate}`),
    reverb: (o) => push(`add-reverb --bus master --size ${o.size} --mix ${o.mix}`),
    delay: (o) => push(`add-delay --bus master --time ${o.time} --feedback ${o.fb} --mix ${o.mix}`),
    comp: () => push(`add-compressor --bus master --threshold -12 --ratio 4`),
  };
  build(api);
  cmds.push(`sfx-synth --config ${cfg} render`);
}

/* --------------------------------------------------------------- weapons */

sfx("shot-ally", 260, (a) => {
  a.voice("b", "square", { freq: 900, dur: 90, gain: -5 });
  a.pitch("b", 320, 80);
  a.env("b", { env: "pluck" });
  a.voice("n", "noise", { dur: 60, gain: -16 });
  a.env("n", { env: "pluck" });
  a.filter("n", { type: "highpass", cutoff: 2200 });
  a.voice("c", "sine", { freq: 1500, dur: 50, gain: -9 });
  a.pitch("c", 700, 45);
  a.env("c", { env: "pluck" });
});

sfx("shot-enemy", 260, (a) => {
  a.voice("b", "saw", { freq: 460, dur: 110, gain: -7 });
  a.pitch("b", 150, 100);
  a.env("b", { env: "pluck" });
  a.filter("b", { type: "lowpass", cutoff: 2600, to: 700, over: 110 });
  a.voice("n", "noise", { dur: 80, gain: -18 });
  a.env("n", { env: "pluck" });
});

sfx("hit", 200, (a) => {
  a.voice("t", "triangle", { freq: 1400, dur: 60, gain: -8 });
  a.pitch("t", 500, 55);
  a.env("t", { env: "pluck" });
  a.voice("n", "noise", { dur: 45, gain: -12 });
  a.env("n", { env: "pluck" });
  a.filter("n", { type: "bandpass", cutoff: 2800, q: 2 });
});

sfx("bullet-wall", 180, (a) => {
  a.voice("n", "noise", { dur: 70, gain: -13 });
  a.env("n", { env: "pluck" });
  a.filter("n", { type: "bandpass", cutoff: 1400, q: 3 });
  a.voice("t", "sine", { freq: 240, dur: 70, gain: -12 });
  a.env("t", { env: "pluck" });
});

/* ----------------------------------------------------------------- wires */

sfx("wire-cut", 220, (a) => {
  a.voice("z", "saw", { freq: 2600, dur: 90, gain: -12 });
  a.pitch("z", 1200, 85);
  a.env("z", { env: "pluck" });
  a.ring("z", 640);
  a.crush("z", { bits: 6, rate: 9000 });
  a.voice("n", "noise", { dur: 70, gain: -15 });
  a.env("n", { env: "pluck" });
  a.filter("n", { type: "highpass", cutoff: 3400 });
});

sfx("wire-clash", 300, (a) => {
  a.voice("m", "square", { freq: 1750, dur: 180, gain: -10 });
  a.fm("m", { mod: 6400, index: 5 });
  a.env("m", { a: 1, d: 70, s: 0.15, r: 130 });
  a.ring("m", 410);
  a.voice("n", "noise", { dur: 90, gain: -13 });
  a.env("n", { env: "pluck" });
  a.filter("n", { type: "highpass", cutoff: 2600 });
  a.reverb({ size: 0.3, mix: 0.16 });
});

sfx("wire-block", 200, (a) => {
  a.voice("s", "sine", { freq: 620, dur: 110, gain: -9 });
  a.pitch("s", 1150, 95);
  a.env("s", { env: "gate" });
  a.voice("n", "noise", { dur: 55, gain: -19 });
  a.env("n", { env: "pluck" });
  a.filter("n", { type: "bandpass", cutoff: 3600, q: 2 });
});

sfx("wire-snap", 700, (a) => {
  a.voice("s", "saw", { freq: 900, dur: 320, gain: -6 });
  a.pitch("s", 90, 300);
  a.env("s", { a: 1, d: 120, s: 0.25, r: 220 });
  a.dist("s", 2.6);
  a.voice("n", "noise", { dur: 260, gain: -12 });
  a.env("n", { env: "linear" });
  a.filter("n", { type: "lowpass", cutoff: 5200, to: 500, over: 280 });
  a.voice("sub", "sine", { freq: 120, dur: 300, gain: -6 });
  a.pitch("sub", 46, 280);
  a.env("sub", { env: "punch" });
});

sfx("wire-online", 750, (a) => {
  a.voice("p", "saw", { freq: 180, dur: 420, gain: -10 });
  a.pitch("p", 880, 400);
  a.env("p", { env: "swell" });
  a.filter("p", { type: "lowpass", cutoff: 600, to: 5200, over: 420 });
  a.voice("b", "sine", { freq: 660, dur: 300, start: 330, gain: -9 });
  a.env("b", { env: "pluck" });
  a.voice("b2", "sine", { freq: 990, dur: 300, start: 380, gain: -12 });
  a.env("b2", { env: "pluck" });
  a.reverb({ size: 0.4, mix: 0.2 });
});

sfx("low-energy", 220, (a) => {
  a.voice("b", "square", { freq: 780, dur: 90, gain: -16 });
  a.env("b", { env: "gate" });
  a.filter("b", { type: "lowpass", cutoff: 1800 });
});

sfx("spin-loop", 260, (a) => {
  a.voice("w", "saw", { freq: 220, dur: 220, gain: -18 });
  a.vib("w", 26, 40);
  a.env("w", { env: "gate" });
  a.filter("w", { type: "bandpass", cutoff: 1500, q: 3 });
  a.voice("n", "noise", { dur: 200, gain: -22 });
  a.env("n", { env: "gate" });
  a.filter("n", { type: "bandpass", cutoff: 2400, q: 4 });
});

/* ---- seamless loop layers: constant amplitude, whole numbers of cycles ---- */

sfx("spin-hum", 500, (a) => {
  a.voice("w", "saw", { freq: 220.5, dur: 500, gain: -13 });
  a.vib("w", 22, 55);
  a.filter("w", { type: "bandpass", cutoff: 1500, q: 3 });
  a.voice("n", "noise", { dur: 500, gain: -20 });
  a.filter("n", { type: "bandpass", cutoff: 2600, q: 5 });
  a.voice("sub", "square", { freq: 110.25, dur: 500, gain: -22 });
  a.filter("sub", { type: "lowpass", cutoff: 700 });
});

sfx("wire-hum", 500, (a) => {
  a.voice("h", "triangle", { freq: 110.25, dur: 500, gain: -20 });
  a.voice("h2", "sine", { freq: 220.5, dur: 500, gain: -25 });
  a.vib("h2", 4, 12);
  a.filter("h", { type: "lowpass", cutoff: 1400 });
});

/* -------------------------------------------------------------- movement */

sfx("boost", 420, (a) => {
  a.voice("n", "noise", { dur: 300, gain: -10 });
  a.env("n", { env: "punch" });
  a.filter("n", { type: "bandpass", cutoff: 500, to: 4200, over: 290, q: 1.6 });
  a.voice("s", "sine", { freq: 160, dur: 240, gain: -9 });
  a.pitch("s", 420, 220);
  a.env("s", { env: "pluck" });
});

/* ----------------------------------------------------------------- cinch */

sfx("cinch-charge", 460, (a) => {
  a.voice("s", "saw", { freq: 200, dur: 330, gain: -9 });
  a.pitch("s", 1800, 320);
  a.env("s", { env: "swell" });
  a.filter("s", { type: "bandpass", cutoff: 700, to: 4000, over: 320, q: 4 });
  a.voice("h", "sine", { freq: 1200, dur: 330, gain: -14 });
  a.pitch("h", 3200, 320);
  a.env("h", { env: "swell" });
});

sfx("cinch-boom", 1400, (a) => {
  a.voice("sub", "sine", { freq: 150, dur: 700, gain: -2 });
  a.pitch("sub", 34, 650);
  a.env("sub", { env: "punch" });
  a.voice("body", "saw", { freq: 420, dur: 500, gain: -7 });
  a.pitch("body", 60, 470);
  a.env("body", { env: "linear" });
  a.dist("body", 3.2);
  a.voice("n", "noise", { dur: 800, gain: -7 });
  a.env("n", { env: "linear" });
  a.filter("n", { type: "lowpass", cutoff: 7000, to: 300, over: 780 });
  a.voice("crk", "noise", { dur: 260, gain: -13 });
  a.env("crk", { env: "pluck" });
  a.filter("crk", { type: "highpass", cutoff: 3000 });
  a.reverb({ size: 0.7, mix: 0.28 });
  a.comp();
});

/* ------------------------------------------------------------- squad ops */

sfx("mark", 300, (a) => {
  a.voice("p", "sine", { freq: 1320, dur: 130, gain: -8 });
  a.env("p", { env: "pluck" });
  a.voice("p2", "sine", { freq: 1980, dur: 150, start: 70, gain: -12 });
  a.env("p2", { env: "pluck" });
  a.delay({ time: 90, fb: 0.22, mix: 0.2 });
});

sfx("form-swap", 240, (a) => {
  a.voice("c", "square", { freq: 620, dur: 70, gain: -12 });
  a.pitch("c", 1240, 60);
  a.env("c", { env: "gate" });
  a.filter("c", { type: "lowpass", cutoff: 3000 });
  a.voice("t", "triangle", { freq: 1600, dur: 60, start: 55, gain: -14 });
  a.env("t", { env: "pluck" });
});

sfx("denied", 260, (a) => {
  a.voice("b", "square", { freq: 200, dur: 150, gain: -12 });
  a.env("b", { env: "gate" });
  a.crush("b", { bits: 4, rate: 6000 });
  a.filter("b", { type: "lowpass", cutoff: 1200 });
});

sfx("kill-chime", 420, (a) => {
  a.voice("a", "sine", { freq: 1046, dur: 200, gain: -10 });
  a.env("a", { env: "pluck" });
  a.voice("b", "sine", { freq: 1568, dur: 240, start: 60, gain: -13 });
  a.env("b", { env: "pluck" });
  a.reverb({ size: 0.35, mix: 0.2 });
});

sfx("squad-wipe", 1000, (a) => {
  a.voice("a", "sine", { freq: 784, dur: 300, gain: -8 });
  a.env("a", { env: "pluck" });
  a.voice("b", "sine", { freq: 1046, dur: 320, start: 110, gain: -9 });
  a.env("b", { env: "pluck" });
  a.voice("c", "sine", { freq: 1568, dur: 420, start: 220, gain: -10 });
  a.env("c", { env: "pluck" });
  a.voice("s", "saw", { freq: 196, dur: 420, start: 220, gain: -16 });
  a.env("s", { env: "swell" });
  a.reverb({ size: 0.55, mix: 0.26 });
});

sfx("squad-out", 620, (a) => {
  a.voice("s", "sine", { freq: 220, dur: 300, gain: -13 });
  a.pitch("s", 90, 280);
  a.env("s", { env: "punch" });
  a.voice("n", "noise", { dur: 260, gain: -19 });
  a.env("n", { env: "linear" });
  a.filter("n", { type: "lowpass", cutoff: 900 });
});

/* -------------------------------------------------------------- pickups */

sfx("pickup-cell", 320, (a) => {
  a.voice("a", "triangle", { freq: 660, dur: 90, gain: -10 });
  a.env("a", { env: "pluck" });
  a.voice("b", "triangle", { freq: 990, dur: 130, start: 70, gain: -11 });
  a.env("b", { env: "pluck" });
});

sfx("pickup-mod", 700, (a) => {
  a.voice("a", "square", { freq: 523, dur: 420, gain: -13 });
  a.arp("a", 12, 14);
  a.env("a", { env: "gate" });
  a.filter("a", { type: "lowpass", cutoff: 4200 });
  a.voice("b", "sine", { freq: 1046, dur: 300, start: 190, gain: -10 });
  a.env("b", { env: "pluck" });
  a.reverb({ size: 0.4, mix: 0.22 });
});

/* --------------------------------------------------------------- reboot */

sfx("reboot-loop", 300, (a) => {
  a.voice("h", "sine", { freq: 330, dur: 240, gain: -17 });
  a.vib("h", 9, 20);
  a.env("h", { env: "gate" });
  a.voice("n", "noise", { dur: 200, gain: -26 });
  a.env("n", { env: "gate" });
  a.filter("n", { type: "bandpass", cutoff: 1800, q: 5 });
});

sfx("reboot-done", 900, (a) => {
  a.voice("a", "sine", { freq: 392, dur: 400, gain: -9 });
  a.env("a", { env: "swell" });
  a.voice("b", "sine", { freq: 587, dur: 400, start: 90, gain: -10 });
  a.env("b", { env: "swell" });
  a.voice("c", "sine", { freq: 784, dur: 420, start: 180, gain: -11 });
  a.env("c", { env: "swell" });
  a.voice("p", "saw", { freq: 140, dur: 400, gain: -16 });
  a.pitch("p", 560, 380);
  a.env("p", { env: "swell" });
  a.filter("p", { type: "lowpass", cutoff: 900, to: 4200, over: 380 });
  a.reverb({ size: 0.5, mix: 0.25 });
});

sfx("player-down", 1500, (a) => {
  a.voice("sub", "sine", { freq: 180, dur: 800, gain: -4 });
  a.pitch("sub", 30, 700);
  a.env("sub", { env: "punch" });
  a.voice("n", "noise", { dur: 700, gain: -10 });
  a.env("n", { env: "linear" });
  a.filter("n", { type: "lowpass", cutoff: 5000, to: 220, over: 680 });
  a.voice("al", "square", { freq: 440, dur: 500, start: 420, gain: -15 });
  a.arp("al", 5, 5);
  a.env("al", { env: "gate" });
  a.filter("al", { type: "lowpass", cutoff: 1500 });
  a.reverb({ size: 0.6, mix: 0.25 });
});

sfx("bot-die", 900, (a) => {
  a.voice("sub", "sine", { freq: 130, dur: 400, gain: -6 });
  a.pitch("sub", 40, 380);
  a.env("sub", { env: "punch" });
  a.voice("n", "noise", { dur: 500, gain: -9 });
  a.env("n", { env: "linear" });
  a.filter("n", { type: "lowpass", cutoff: 5500, to: 400, over: 480 });
  a.voice("m", "square", { freq: 700, dur: 180, gain: -15 });
  a.pitch("m", 120, 170);
  a.env("m", { env: "pluck" });
  a.crush("m", { bits: 5, rate: 8000 });
});

/* ----------------------------------------------------------------- zone */

sfx("zone-warn", 900, (a) => {
  a.voice("s", "square", { freq: 520, dur: 600, gain: -14 });
  a.arp("s", 7, 3);
  a.env("s", { env: "gate" });
  a.filter("s", { type: "lowpass", cutoff: 1700 });
  a.reverb({ size: 0.5, mix: 0.2 });
});

sfx("zone-close", 1600, (a) => {
  a.voice("r", "noise", { dur: 1200, gain: -9 });
  a.env("r", { env: "swell" });
  a.filter("r", { type: "lowpass", cutoff: 260, q: 2 });
  a.voice("s", "saw", { freq: 90, dur: 1100, gain: -11 });
  a.vib("s", 4, 14);
  a.env("s", { env: "swell" });
  a.dist("s", 2.2);
  a.voice("al", "square", { freq: 620, dur: 800, start: 200, gain: -17 });
  a.arp("al", 7, 4);
  a.env("al", { env: "gate" });
  a.reverb({ size: 0.7, mix: 0.3 });
});

sfx("surge-take", 1500, (a) => {
  a.voice("s", "saw", { freq: 110, dur: 900, gain: -8 });
  a.pitch("s", 880, 850);
  a.env("s", { env: "swell" });
  a.filter("s", { type: "lowpass", cutoff: 500, to: 6000, over: 880 });
  a.voice("b1", "square", { freq: 523, dur: 700, start: 350, gain: -12 });
  a.env("b1", { env: "gate" });
  a.voice("b2", "square", { freq: 784, dur: 700, start: 430, gain: -13 });
  a.env("b2", { env: "gate" });
  a.voice("b3", "sine", { freq: 1568, dur: 600, start: 520, gain: -12 });
  a.env("b3", { env: "pluck" });
  a.voice("n", "noise", { dur: 700, gain: -16 });
  a.env("n", { env: "swell" });
  a.filter("n", { type: "highpass", cutoff: 3000 });
  a.reverb({ size: 0.6, mix: 0.28 });
  a.comp();
});

sfx("prime-near", 1600, (a) => {
  a.voice("d", "saw", { freq: 55, dur: 1200, gain: -7 });
  a.vib("d", 3, 8);
  a.env("d", { env: "swell" });
  a.dist("d", 2.0);
  a.filter("d", { type: "lowpass", cutoff: 420 });
  a.voice("m", "square", { freq: 233, dur: 900, start: 180, gain: -18 });
  a.env("m", { env: "swell" });
  a.filter("m", { type: "bandpass", cutoff: 900, q: 3 });
  a.reverb({ size: 0.8, mix: 0.35 });
});

sfx("combo", 520, (a) => {
  a.voice("a", "square", { freq: 880, dur: 130, gain: -12 });
  a.pitch("a", 1320, 120);
  a.env("a", { env: "gate" });
  a.filter("a", { type: "lowpass", cutoff: 5000 });
  a.voice("b", "sine", { freq: 1760, dur: 240, start: 90, gain: -12 });
  a.env("b", { env: "pluck" });
  a.voice("c", "sine", { freq: 2640, dur: 200, start: 170, gain: -16 });
  a.env("c", { env: "pluck" });
  a.reverb({ size: 0.35, mix: 0.2 });
});

/* ------------------------------------------------------------------- ui */

sfx("ui-move", 140, (a) => {
  a.voice("t", "square", { freq: 900, dur: 45, gain: -15 });
  a.env("t", { env: "pluck" });
  a.filter("t", { type: "lowpass", cutoff: 3000 });
});

sfx("ui-select", 420, (a) => {
  a.voice("a", "square", { freq: 660, dur: 90, gain: -12 });
  a.pitch("a", 1320, 80);
  a.env("a", { env: "gate" });
  a.filter("a", { type: "lowpass", cutoff: 4000 });
  a.voice("b", "sine", { freq: 1760, dur: 180, start: 80, gain: -14 });
  a.env("b", { env: "pluck" });
  a.reverb({ size: 0.3, mix: 0.18 });
});

sfx("victory", 2600, (a) => {
  const notes = [[523, 0], [659, 130], [784, 260], [1046, 390]];
  notes.forEach(([f, s], i) => {
    a.voice(`n${i}`, "square", { freq: f, dur: 900 - i * 60, start: s, gain: -12 });
    a.env(`n${i}`, { env: "swell" });
    a.filter(`n${i}`, { type: "lowpass", cutoff: 4500 });
    a.voice(`s${i}`, "sine", { freq: f * 2, dur: 800, start: s, gain: -18 });
    a.env(`s${i}`, { env: "pluck" });
  });
  a.voice("bass", "saw", { freq: 130, dur: 1600, start: 260, gain: -11 });
  a.env("bass", { env: "swell" });
  a.filter("bass", { type: "lowpass", cutoff: 1200 });
  a.reverb({ size: 0.7, mix: 0.3 });
  a.comp();
});

sfx("defeat", 2600, (a) => {
  a.voice("a", "saw", { freq: 220, dur: 1400, gain: -11 });
  a.pitch("a", 98, 1300);
  a.env("a", { env: "swell" });
  a.filter("a", { type: "lowpass", cutoff: 2200, to: 400, over: 1300 });
  a.voice("b", "sine", { freq: 330, dur: 1200, start: 200, gain: -14 });
  a.pitch("b", 155, 1100);
  a.env("b", { env: "swell" });
  a.voice("n", "noise", { dur: 1500, gain: -22 });
  a.env("n", { env: "swell" });
  a.filter("n", { type: "lowpass", cutoff: 700 });
  a.reverb({ size: 0.8, mix: 0.35 });
});

/* ------------------------------------------------------------------- run */

fs.writeFileSync(path.join(WORK, "build.sh"), "set -e\n" + cmds.join("\n") + "\n");
console.log(`running ${cmds.length} sfx operations…`);
execSync(`bash ${path.join(WORK, "build.sh")}`, { stdio: ["ignore", "ignore", "inherit"] });
console.log("sfx done →", OUT);
