/* Sequences the game's music beds into src/assets/music with the `music` tool. */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const OUT = path.resolve("src/assets/music");
const WORK = path.resolve(".artwork/music");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });

const cmds = [];

function track(name, ms, bpm, build) {
  const cfg = path.join(WORK, `${name}.cfg.json`);
  fs.writeFileSync(cfg, JSON.stringify({
    sample_rate: 22050, channels: "mono", max_duration_ms: ms, seed: 4242, bank: "default",
    log: path.join(WORK, `${name}.log.json`),
    preview: path.join(WORK, `${name}.png`),
    wav: path.join(OUT, `${name}.wav`),
    mid: path.join(WORK, `${name}.mid`),
  }));
  const push = (s) => cmds.push(`music --config ${cfg} ${s}`);
  push("init");
  push(`set-tempo --bpm ${bpm}`);
  push(`set-time-signature --num 4 --den 4`);
  const api = {
    def: (n, instr) => push(`define-track --name ${n} --instrument ${instr}`),
    fx: (n, o) => push(`set-track-fx --track ${n}` +
      (o.gain !== undefined ? ` --gain ${o.gain}` : "") +
      (o.pan !== undefined ? ` --pan ${o.pan}` : "") +
      (o.reverb !== undefined ? ` --reverb ${o.reverb}` : "") +
      (o.env ? ` --env ${o.env}` : "")),
    n: (tr, pitch, t, dur, vel = 100) => push(`add-note --track ${tr} --pitch ${pitch} --t ${round(t)} --dur ${round(dur)} --velocity ${Math.round(vel)}`),
  };
  build(api);
  push("render");
}
const round = (v) => Math.round(v * 1000) / 1000;

/* ------------------------------------------------------------- the battle */

// A minor: i - VI - III - VII
const PROG = [
  { root: "A1", chord: ["A2", "C3", "E3"], arp: ["A3", "C4", "E4", "A4"] },
  { root: "F1", chord: ["F2", "A2", "C3"], arp: ["F3", "A3", "C4", "F4"] },
  { root: "C2", chord: ["C3", "E3", "G3"], arp: ["C4", "E4", "G4", "C5"] },
  { root: "G1", chord: ["G2", "B2", "D3"], arp: ["G3", "B3", "D4", "G4"] },
];

function battle(name, bpm, bars, intensity) {
  track(name, Math.ceil((bars * 4 * 60 / bpm) * 1000) + 400, bpm, (a) => {
    a.def("kick", "sine"); a.fx("kick", { gain: -4, env: "punch" });
    a.def("sub", "sine"); a.fx("sub", { gain: -9, env: "pluck" });
    a.def("hat", "square"); a.fx("hat", { gain: -19, pan: 0.2, env: "pluck" });
    a.def("snare", "square"); a.fx("snare", { gain: -16, env: "pluck" });
    a.def("bass", "saw"); a.fx("bass", { gain: -10, env: "gate" });
    a.def("arp", "square"); a.fx("arp", { gain: -15, pan: -0.3, reverb: 0.18, env: "pluck" });
    a.def("pad", "triangle"); a.fx("pad", { gain: -17, reverb: 0.5, env: "swell" });
    a.def("lead", "saw"); a.fx("lead", { gain: -11, pan: 0.25, reverb: 0.28, env: "gate" });

    for (let bar = 0; bar < bars; bar++) {
      const t0 = bar * 4;
      const p = PROG[bar % 4];
      const section = Math.floor(bar / 8) % 4;
      const busy = intensity + (section === 1 || section === 3 ? 1 : 0);

      // pad on every bar
      for (const c of p.chord) a.n("pad", c, t0, 3.9, 62);

      if (bar >= 2) {
        // kick: four on the floor with a syncopated pickup
        for (let b = 0; b < 4; b++) a.n("kick", "A0", t0 + b, 0.42, 118);
        if (busy >= 1) a.n("kick", "A0", t0 + 2.75, 0.3, 92);
        a.n("sub", p.root, t0, 1.6, 96);
        a.n("sub", p.root, t0 + 2, 1.2, 82);
      }
      if (bar >= 4) {
        // hats
        const div = busy >= 2 ? 0.25 : 0.5;
        for (let b = 0; b < 4; b += div) a.n("hat", "A6", t0 + b, 0.12, b % 1 === 0 ? 74 : 52);
        a.n("snare", "D4", t0 + 1, 0.16, 96);
        a.n("snare", "D4", t0 + 3, 0.16, 96);
        if (busy >= 2) a.n("snare", "D4", t0 + 3.5, 0.14, 66);
      }
      if (bar >= 4) {
        // driving eighth-note bass
        const pat = [0, 0.5, 1, 1.75, 2, 2.5, 3, 3.5];
        for (let i = 0; i < pat.length; i++) {
          a.n("bass", p.root, t0 + pat[i], 0.4, i === 0 ? 112 : 88);
        }
      }
      if (bar >= 8 && section !== 2) {
        // sixteenth arpeggio
        for (let i = 0; i < 16; i++) {
          const note = p.arp[(i + (i >= 8 ? 2 : 0)) % 4];
          a.n("arp", note, t0 + i * 0.25, 0.22, 64 + (i % 4 === 0 ? 22 : 0));
        }
      }
      if (bar >= 16 && (section === 2 || section === 3)) {
        // lead motif
        const mel = [
          [0, "E4", 1], [1, "G4", 0.5], [1.5, "A4", 1.5], [3, "E4", 1],
        ];
        const mel2 = [
          [0, "C5", 0.75], [0.75, "B4", 0.75], [1.5, "A4", 1], [2.5, "E4", 1.5],
        ];
        const use = bar % 2 === 0 ? mel : mel2;
        for (const [off, pitch, dur] of use) a.n("lead", pitch, t0 + off, dur, 86);
      }
    }
  });
}

battle("battle", 142, 32, 1);
battle("final", 152, 24, 2);

/* --------------------------------------------------------------- the menu */

track("menu", 52000, 84, (a) => {
  a.def("pad", "triangle"); a.fx("pad", { gain: -10, reverb: 0.65, env: "swell" });
  a.def("pad2", "sine"); a.fx("pad2", { gain: -14, pan: -0.35, reverb: 0.6, env: "swell" });
  a.def("bell", "sine"); a.fx("bell", { gain: -13, pan: 0.3, reverb: 0.55, env: "pluck" });
  a.def("bass", "sine"); a.fx("bass", { gain: -10, env: "swell" });
  a.def("pulse", "square"); a.fx("pulse", { gain: -22, pan: 0.4, reverb: 0.3, env: "pluck" });

  const prog = [
    { b: "A1", c: ["A3", "C4", "E4"] },
    { b: "F1", c: ["F3", "A3", "C4"] },
    { b: "D2", c: ["D3", "F3", "A3"] },
    { b: "E2", c: ["E3", "G3", "B3"] },
  ];
  const bars = 16;
  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4;
    const p = prog[bar % 4];
    a.n("bass", p.b, t0, 3.9, 84);
    for (const c of p.c) a.n("pad", c, t0, 3.9, 58);
    a.n("pad2", p.c[0], t0 + 0.5, 3.2, 44);
    if (bar >= 4) {
      const seq = [0, 1.5, 2.5, 3.5];
      for (let i = 0; i < seq.length; i++) {
        a.n("pulse", p.c[i % p.c.length], t0 + seq[i], 0.2, 60);
      }
    }
    if (bar >= 8) {
      const mel = [["E5", 0, 1.5], ["C5", 1.5, 1], ["A4", 2.5, 1.5]];
      const mel2 = [["G4", 0, 1], ["A4", 1, 1], ["E5", 2, 2]];
      for (const [pitch, off, dur] of (bar % 2 ? mel2 : mel)) a.n("bell", pitch, t0 + off, dur, 70);
    }
  }
});

fs.writeFileSync(path.join(WORK, "build.sh"), "set -e\n" + cmds.join("\n") + "\n");
console.log(`running ${cmds.length} music operations…`);
execSync(`bash ${path.join(WORK, "build.sh")}`, { stdio: ["ignore", "ignore", "inherit"] });
console.log("music done →", OUT);
