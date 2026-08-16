/* Generates every sprite in src/assets/img with the `draw` / `draw-sheet` tools.
 * Run once during authoring; the PNGs are committed. Not part of `npm run build`. */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const OUT = path.resolve("src/assets/img");
const WORK = path.resolve(".artwork");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });

const cmds = [];
const q = (v) => String(v);

/* ---------------------------------------------------------------- canvases */

function canvas(name, w, h, draw, bg = "#00000000") {
  const cfg = path.join(WORK, `${name}.cfg.json`);
  fs.writeFileSync(cfg, JSON.stringify({
    width: w, height: h, background: bg,
    actions: path.join(WORK, `${name}.actions.json`),
    preview: path.join(OUT, `${name}.png`),
    layers: path.join(WORK, `${name}.layers.json`),
  }));
  cmds.push(`draw --config ${cfg} init`);
  const d = ops("draw", cfg, "");
  draw(d);
}

function sheet(name, w, h, frames, drawFrame, bg = "#00000000") {
  const cfg = path.join(WORK, `${name}.cfg.json`);
  fs.writeFileSync(cfg, JSON.stringify({
    width: w, height: h, background: bg,
    frames: Array.from({ length: frames }, (_, i) => i),
    actions: path.join(WORK, `${name}.a_{frame}.json`),
    preview: path.join(OUT, `${name}-{frame}.png`),
    layers: path.join(WORK, `${name}.layers.json`),
  }));
  cmds.push(`draw-sheet --config ${cfg} init`);
  for (let f = 0; f < frames; f++) {
    drawFrame(ops("draw-sheet", cfg, `--frame ${f}`), f, frames);
  }
}

function ops(bin, cfg, extra) {
  const push = (s) => cmds.push(`${bin} --config ${cfg} ${extra} ${s}`);
  return {
    rect: (x, y, w, h, c) => push(`fill-rect --x=${r(x)} --y=${r(y)} --width=${r(w)} --height=${r(h)} --color=${c}`),
    srect: (x, y, w, h, c) => push(`stroke-rect --x=${r(x)} --y=${r(y)} --width=${r(w)} --height=${r(h)} --color=${c}`),
    circ: (x, y, rad, c) => push(`fill-circle --cx=${r(x)} --cy=${r(y)} --r=${r(rad)} --color=${c}`),
    ring: (x, y, rad, c) => push(`stroke-circle --cx=${r(x)} --cy=${r(y)} --r=${r(rad)} --color=${c}`),
    line: (x0, y0, x1, y1, c) => push(`line --x0=${r(x0)} --y0=${r(y0)} --x1=${r(x1)} --y1=${r(y1)} --color=${c}`),
    px: (x, y, c) => push(`set-pixel --x=${r(x)} --y=${r(y)} --color=${c}`),
    mirror: (ax) => push(`mirror-horizontal --axis-x=${r(ax)}`),
    fill: (x, y, c) => push(`flood-fill --x=${r(x)} --y=${r(y)} --color=${c}`),
    /** thick line built from parallel 1px lines */
    thick: (x0, y0, x1, y1, w, c) => {
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const n = Math.max(1, Math.round(w));
      for (let i = 0; i < n; i++) {
        const o = i - (n - 1) / 2;
        push(`line --x0=${r(x0 + nx * o)} --y0=${r(y0 + ny * o)} --x1=${r(x1 + nx * o)} --y1=${r(y1 + ny * o)} --color=${c}`);
      }
    },
    /** soft radial blob: concentric low-alpha discs */
    blob: (x, y, rad, c, steps = 22, a = 14) => {
      for (let i = steps; i >= 1; i--) {
        push(`fill-circle --cx=${r(x)} --cy=${r(y)} --r=${r(rad * i / steps)} --color=${c}${hex(a)}`);
      }
    },
    arcDots: (x, y, rad, from, to, n, c, dot = 1) => {
      for (let i = 0; i < n; i++) {
        const a = from + (to - from) * (i / Math.max(1, n - 1));
        push(`fill-circle --cx=${r(x + Math.cos(a) * rad)} --cy=${r(y + Math.sin(a) * rad)} --r=${r(dot)} --color=${c}`);
      }
    },
  };
}

const r = (v) => Math.round(v);
const hex = (a) => a.toString(16).padStart(2, "0");

/* ------------------------------------------------------------------- bots */

const TEAMS = {
  player: { main: "#5fe6ff", glow: "#c8fbff", deep: "#0e3d55" },
  rose:   { main: "#ff5f8f", glow: "#ffc6d8", deep: "#4d1024" },
  amber:  { main: "#ffa63c", glow: "#ffe0b4", deep: "#4d2c08" },
  lime:   { main: "#9bf24d", glow: "#e0ffbc", deep: "#294a0e" },
  violet: { main: "#b76bff", glow: "#e6ccff", deep: "#360f52" },
  teal:   { main: "#3ce0b0", glow: "#b5ffe9", deep: "#0b4a3c" },
};
const M0 = "#1b2330", M1 = "#39465a", M2 = "#54677f", M3 = "#0d121b", M4 = "#7b8fa6";

function bot(name, t, lead) {
  canvas(name, 64, 64, (d) => {
    // ---- left half (mirrored across x=32) ----
    // rear block
    d.rect(14, 38, 18, 15, M0);
    d.rect(16, 40, 14, 11, M1);
    // hull
    d.circ(32, 33, 16, M1);
    d.circ(32, 33, 13, M2);
    d.circ(32, 33, 11, M1);
    d.ring(32, 33, 16, M3);
    // front dome
    d.circ(32, 22, 11, M2);
    d.circ(32, 22, 9, M1);
    d.ring(32, 22, 11, M3);
    // side pod
    d.rect(5, 27, 12, 20, M0);
    d.circ(11, 27, 6, M1);
    d.circ(11, 47, 6, M0);
    d.rect(6, 28, 10, 18, M1);
    d.rect(7, 31, 7, 4, t.main);
    d.rect(7, 37, 7, 2, M0);
    d.line(5, 28, 5, 46, M2);
    // thruster
    d.rect(7, 47, 8, 5, M3);
    d.rect(8, 49, 6, 4, t.main);
    d.rect(9, 51, 4, 3, t.glow);
    // wire connector nub
    d.circ(3, 35, 4, M0);
    d.circ(3, 35, 2, t.glow);
    d.ring(3, 35, 4, M2);
    // panel lines
    d.line(21, 23, 21, 45, M0);
    d.line(25, 19, 25, 47, M0);
    d.rect(17, 43, 8, 3, t.deep);
    if (lead) {
      d.rect(19, 11, 5, 12, M1);
      d.rect(20, 12, 3, 10, t.main);
      d.circ(21, 10, 3, M0);
      d.circ(21, 10, 1, t.glow);
      d.rect(14, 21, 6, 7, M2);
      d.rect(15, 22, 4, 5, t.deep);
    }
    d.mirror(32);
    // ---- centre line (after mirror) ----
    d.rect(30, 5, 5, 18, M2);
    d.rect(31, 6, 3, 16, M1);
    d.rect(30, 3, 5, 4, M0);
    d.circ(32, 4, 2, t.main);
    d.circ(32, 3, 1, t.glow);
    d.rect(28, 20, 9, 3, M0);
    // core
    d.circ(32, 34, lead ? 9 : 8, M3);
    d.ring(32, 34, lead ? 9 : 8, M2);
    d.circ(32, 34, lead ? 7 : 6, t.deep);
    d.circ(32, 34, lead ? 5 : 4, t.main);
    d.circ(32, 34, lead ? 3 : 2, t.glow);
    d.circ(32, 34, 1, "#ffffff");
    if (lead) {
      d.ring(32, 34, 11, t.deep);
      d.circ(32, 47, 2, t.glow);
    }
  });
}

/** The heavy: a squat, twin-pronged chassis so a band never reads as four clones. */
function heavy(name, t) {
  canvas(name, 64, 64, (d) => {
    d.rect(12, 36, 20, 18, M0);
    d.rect(14, 38, 16, 14, M1);
    d.circ(32, 36, 18, M1);
    d.circ(32, 36, 15, M2);
    d.circ(32, 36, 12, M1);
    d.ring(32, 36, 18, M3);
    // shoulder blocks
    d.rect(3, 24, 15, 16, M0);
    d.rect(4, 25, 13, 14, M1);
    d.rect(5, 27, 10, 5, t.main);
    d.rect(5, 34, 10, 2, M0);
    d.ring(10, 32, 8, M3);
    // prong
    d.rect(9, 10, 7, 16, M2);
    d.rect(10, 11, 5, 14, M1);
    d.rect(10, 7, 5, 5, M0);
    d.circ(12, 8, 2, t.glow);
    // thruster
    d.rect(6, 47, 9, 6, M3);
    d.rect(7, 49, 7, 5, t.main);
    d.rect(9, 52, 3, 3, t.glow);
    // wire nub
    d.circ(2, 40, 4, M0);
    d.circ(2, 40, 2, t.glow);
    d.line(19, 26, 19, 48, M0);
    d.rect(20, 46, 10, 4, t.deep);
    d.mirror(32);
    d.rect(29, 16, 7, 12, M2);
    d.rect(30, 17, 5, 10, M1);
    d.rect(29, 12, 7, 5, M0);
    d.circ(32, 13, 2, t.main);
    d.circ(32, 36, 9, M3);
    d.ring(32, 36, 9, M2);
    d.circ(32, 36, 7, t.deep);
    d.circ(32, 36, 5, t.main);
    d.circ(32, 36, 3, t.glow);
    d.circ(32, 36, 1, "#ffffff");
    d.rect(26, 29, 13, 3, M0);
  });
}

for (const [key, t] of Object.entries(TEAMS)) {
  bot(`bot-${key}`, t, false);
  bot(`bot-lead-${key}`, t, true);
  heavy(`bot-heavy-${key}`, t);
}

/* -------------------------------------------------------------- particles */

canvas("p-glow", 64, 64, (d) => { d.blob(32, 32, 31, "#ffffff", 26, 15); });
canvas("p-smoke", 64, 64, (d) => {
  d.blob(32, 32, 28, "#ffffff", 20, 9);
  d.blob(22, 26, 15, "#ffffff", 12, 8);
  d.blob(41, 37, 13, "#ffffff", 12, 8);
  d.blob(28, 42, 11, "#ffffff", 10, 7);
});
canvas("p-spark", 32, 32, (d) => {
  d.blob(16, 16, 9, "#ffffff", 9, 22);
  d.thick(2, 16, 30, 16, 3, "#ffffff");
  d.thick(16, 6, 16, 26, 2, "#ffffffcc");
  d.circ(16, 16, 3, "#ffffff");
});
canvas("p-shard", 16, 16, (d) => {
  d.rect(5, 2, 6, 12, M2);
  d.rect(6, 3, 4, 10, M4);
  d.line(5, 2, 5, 13, M0);
  d.line(10, 2, 10, 13, M0);
  d.rect(6, 3, 2, 3, "#c9d9ea");
});
canvas("decal-scorch", 128, 128, (d) => {
  d.blob(64, 64, 58, "#000000", 18, 12);
  d.blob(48, 54, 26, "#000000", 10, 12);
  d.blob(80, 74, 24, "#000000", 10, 12);
  d.ring(64, 64, 40, "#2a1a12aa");
  d.ring(64, 64, 44, "#2a1a1288");
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    d.circ(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50, 3, "#00000055");
  }
});
/* ---- large ground decals: the yard needs history under the fighting ---- */
canvas("decal-pad", 256, 256, (d) => {
  d.ring(128, 128, 118, "#1b2a3aaa");
  d.ring(128, 128, 116, "#16232f88");
  d.ring(128, 128, 96, "#243546aa");
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    d.thick(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100, 128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118, 7, "#2c4055aa");
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    d.thick(128 + Math.cos(a) * 40, 128 + Math.sin(a) * 40, 128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80, 10, "#28394caa");
  }
  d.ring(128, 128, 34, "#324a60aa");
  d.circ(128, 128, 12, "#1c2a38aa");
});

canvas("decal-chevron", 256, 256, (d) => {
  for (let i = 0; i < 5; i++) {
    const y = 42 + i * 40;
    d.thick(30, y, 128, y - 26, 12, i % 2 ? "#3a3320aa" : "#22303faa");
    d.thick(128, y - 26, 226, y, 12, i % 2 ? "#3a3320aa" : "#22303faa");
  }
});

canvas("decal-stain", 256, 256, (d) => {
  d.blob(128, 128, 108, "#000000", 14, 9);
  d.blob(88, 96, 54, "#000000", 10, 8);
  d.blob(170, 152, 46, "#000000", 10, 8);
  d.blob(120, 180, 38, "#0a1a22", 8, 10);
});

canvas("decal-grate", 256, 256, (d) => {
  d.rect(24, 24, 208, 208, "#0f1a24aa");
  for (let i = 0; i < 9; i++) {
    d.rect(34, 34 + i * 22, 188, 9, "#1b2a38aa");
  }
  d.srect(24, 24, 208, 208, "#2b3f52aa");
  d.srect(28, 28, 200, 200, "#16222eaa");
  for (const [x, y] of [[34, 34], [214, 34], [34, 214], [214, 214]]) d.circ(x, y, 5, "#28394caa");
});

canvas("bullet", 48, 16, (d) => {
  d.blob(30, 8, 8, "#ffffff", 8, 26);
  d.thick(6, 8, 42, 8, 3, "#ffffffbb");
  d.thick(18, 8, 42, 8, 5, "#ffffff99");
  d.circ(40, 8, 4, "#ffffff");
  d.circ(42, 8, 2, "#ffffff");
});

/* ------------------------------------------------------------------- sheets */

sheet("fx-boom", 128, 128, 8, (d, f, n) => {
  const k = f / (n - 1);
  const rad = 8 + k * 54;
  const cols = ["#ffffff", "#fff3c0", "#ffd27a", "#ff9a3c", "#ff6a2a", "#e0421f", "#8e2412", "#4a1408"];
  d.blob(64, 64, rad * 1.15, cols[f], 12, Math.round(26 * (1 - k * 0.8)) + 3);
  d.ring(64, 64, rad, cols[Math.max(0, f - 1)]);
  d.ring(64, 64, rad + 1, cols[f]);
  if (f < 5) {
    d.blob(64, 64, rad * 0.5, "#ffffff", 8, Math.round(30 * (1 - k)) + 4);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + f * 0.12;
    const r0 = rad * 0.7, r1 = rad * (1.25 + (i % 3) * 0.12);
    d.thick(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0, 64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1,
      Math.max(1, 4 - f * 0.4), cols[Math.min(7, f + 1)] + "cc");
  }
});

sheet("fx-hit", 64, 64, 6, (d, f, n) => {
  const k = f / (n - 1);
  const rad = 6 + k * 20;
  const a = Math.round(255 * (1 - k) * 0.9);
  d.blob(32, 32, rad * 0.8, "#ffffff", 8, Math.round(24 * (1 - k)) + 3);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.4;
    d.thick(32 + Math.cos(ang) * rad * 0.2, 32 + Math.sin(ang) * rad * 0.2,
      32 + Math.cos(ang) * rad, 32 + Math.sin(ang) * rad, Math.max(1, 3 - f * 0.4), "#ffffff" + hex(a));
  }
  d.ring(32, 32, rad, "#ffffff" + hex(Math.round(a * 0.7)));
});

sheet("fx-cinch", 256, 256, 8, (d, f, n) => {
  const inPhase = f < 4;
  const k = inPhase ? f / 3 : (f - 4) / 3;
  const rad = inPhase ? 118 - k * 92 : 26 + k * 100;
  const a = inPhase ? Math.round(120 + k * 120) : Math.round(230 * (1 - k * 0.9));
  const col = inPhase ? "#a7f4ff" : "#ffffff";
  d.ring(128, 128, rad, col + hex(a));
  d.ring(128, 128, rad + 1, col + hex(a));
  d.ring(128, 128, rad + 2, col + hex(Math.round(a * 0.6)));
  d.ring(128, 128, rad - 2, col + hex(Math.round(a * 0.6)));
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + f * 0.18;
    const r0 = inPhase ? rad : rad * 0.55, r1 = inPhase ? rad + 34 : rad * 1.18;
    d.thick(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0,
      128 + Math.cos(ang) * r1, 128 + Math.sin(ang) * r1, inPhase ? 2 : 3, col + hex(Math.round(a * 0.8)));
  }
  if (!inPhase) d.blob(128, 128, 40 * (1 - k) + 8, "#ffffff", 10, Math.round(22 * (1 - k)) + 2);
});

sheet("fx-spawn", 128, 128, 6, (d, f, n) => {
  const k = f / (n - 1);
  const rad = 56 - k * 42;
  const a = Math.round(90 + k * 150);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 - k * 1.4;
    d.thick(64 + Math.cos(ang) * rad, 64 + Math.sin(ang) * rad,
      64 + Math.cos(ang) * (rad + 16), 64 + Math.sin(ang) * (rad + 16), 3, "#ffffff" + hex(a));
  }
  d.ring(64, 64, rad, "#ffffff" + hex(Math.round(a * 0.7)));
  d.blob(64, 64, 8 + k * 26, "#ffffff", 10, Math.round(4 + k * 16));
});

sheet("core", 64, 64, 8, (d, f, n) => {
  const p = Math.sin((f / n) * Math.PI * 2);
  d.blob(32, 32, 22 + p * 3, "#8fb6d6", 12, 10);
  d.ring(32, 32, 18 + p * 2, "#dff4ff");
  d.ring(32, 32, 19 + p * 2, "#9fd8ee");
  // rotating brackets
  for (let i = 0; i < 3; i++) {
    const a0 = (i / 3) * Math.PI * 2 + (f / n) * Math.PI * 2;
    d.arcDots(32, 32, 14, a0, a0 + 0.9, 7, "#eafaff", 1.6);
  }
  // shell
  d.circ(32, 32, 9, "#c9e8f7");
  d.circ(32, 32, 7, "#ffffff");
  d.circ(32, 32, 4 + p, "#ffffff");
  d.ring(32, 32, 10, "#7fb9d4");
});

/* ------------------------------------------------------------------ pylons */

canvas("pylon-0", 128, 128, (d) => {
  d.circ(64, 68, 46, "#0f1622");
  d.circ(64, 62, 44, "#232d3d");
  d.circ(64, 60, 38, "#313f53");
  d.ring(64, 60, 38, "#101822");
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    d.circ(64 + Math.cos(a) * 30, 60 + Math.sin(a) * 30, 4, "#4d5f77");
    d.circ(64 + Math.cos(a) * 30, 60 + Math.sin(a) * 30, 2, "#151d29");
  }
  d.circ(64, 58, 20, "#3c4c62");
  d.ring(64, 58, 20, "#0f1622");
  d.circ(64, 58, 12, "#222c3b");
  d.rect(52, 54, 24, 4, "#5b6f88");
  d.rect(58, 46, 12, 4, "#5b6f88");
});

canvas("pylon-1", 128, 128, (d) => {
  d.circ(64, 74, 42, "#0d141e");
  d.rect(24, 34, 80, 52, "#28323f");
  d.circ(64, 34, 40, "#39465a");
  d.circ(64, 86, 40, "#1d2734");
  d.rect(24, 40, 80, 8, "#5a6a80");
  d.rect(24, 52, 80, 3, "#161e29");
  d.rect(24, 70, 80, 3, "#161e29");
  d.circ(64, 34, 40, "#39465a");
  d.ring(64, 34, 40, "#101720");
  d.circ(64, 34, 28, "#48586e");
  d.circ(64, 34, 14, "#2a3543");
  d.circ(64, 34, 6, "#7f8fa6");
  d.rect(20, 34, 6, 52, "#1a222e");
  d.rect(102, 34, 6, 52, "#1a222e");
});

canvas("pylon-2", 128, 128, (d) => {
  d.circ(64, 80, 40, "#0c121b");
  d.rect(34, 24, 60, 76, "#222b39");
  d.rect(38, 20, 52, 72, "#333f52");
  d.rect(42, 24, 44, 12, "#46566d");
  d.rect(42, 44, 44, 6, "#151d28");
  d.rect(42, 58, 44, 6, "#151d28");
  d.rect(52, 12, 24, 12, "#1c242f");
  d.circ(64, 12, 8, "#2b4457");
  d.circ(64, 12, 4, "#7fb2c9");
  d.rect(34, 92, 60, 10, "#161d27");
  d.rect(38, 26, 4, 64, "#54677f");
  d.rect(86, 26, 4, 64, "#54677f");
});

/* ------------------------------------------------------------------ ground */

canvas("ground-plate", 256, 256, (d) => {
  d.rect(0, 0, 256, 256, "#080d15");
  for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
    const x = px * 128, y = py * 128;
    d.rect(x + 3, y + 3, 122, 122, (px + py) % 2 ? "#0b111b" : "#0c1320");
    d.srect(x + 3, y + 3, 122, 122, "#121b28");
    d.rect(x + 12, y + 12, 104, 3, "#0e1622");
    d.rect(x + 12, y + 112, 104, 3, "#0e1622");
    for (const [cx, cy] of [[14, 14], [112, 14], [14, 112], [112, 112]]) {
      d.circ(x + cx, y + cy, 3, "#16202e");
      d.circ(x + cx, y + cy, 1, "#0a0f18");
    }
  }
  // seam lines that continue across tiles
  d.rect(0, 0, 256, 2, "#141d2b");
  d.rect(0, 0, 2, 256, "#141d2b");
  d.rect(126, 0, 2, 256, "#101823");
  d.rect(0, 126, 256, 2, "#101823");
  // scattered wear
  for (let i = 0; i < 26; i++) {
    const x = (i * 97) % 240 + 8, y = (i * 53) % 240 + 8;
    d.circ(x, y, 2 + (i % 3), "#0a1119");
  }
  d.rect(150, 40, 60, 4, "#131c29");
  d.rect(40, 180, 70, 4, "#131c29");
});

/* ----------------------------------------------------------------- pickups */

canvas("pickup-cell", 48, 48, (d) => {
  d.blob(24, 24, 22, "#39ffbe", 10, 9);
  d.rect(12, 10, 24, 28, "#16303a");
  d.srect(12, 10, 24, 28, "#3affc0");
  d.rect(15, 13, 18, 22, "#0d2029");
  d.rect(21, 16, 6, 16, "#3affc0");
  d.rect(17, 21, 14, 6, "#3affc0");
  d.rect(16, 6, 16, 4, "#4e7f8f");
  d.rect(20, 3, 8, 4, "#7fd8c8");
  d.rect(12, 38, 24, 3, "#4e7f8f");
});

canvas("pickup-surge", 64, 64, (d) => {
  d.blob(32, 32, 30, "#ffffff", 12, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    d.thick(32 + Math.cos(a) * 12, 32 + Math.sin(a) * 12, 32 + Math.cos(a) * 26, 32 + Math.sin(a) * 26, 3, "#bff0ff");
  }
  d.circ(32, 32, 15, "#0a1620");
  d.ring(32, 32, 15, "#ffffff");
  d.ring(32, 32, 17, "#7fdcff");
  d.thick(30, 20, 24, 33, 3, "#ffffff");
  d.thick(24, 33, 33, 33, 3, "#ffffff");
  d.thick(33, 33, 28, 45, 3, "#ffffff");
  d.circ(32, 32, 4, "#ffffff");
});

const MODICONS = [
  ["mod-barb", "#ff5d7a", (d, c) => {
    d.thick(8, 34, 40, 14, 3, c);
    for (let i = 0; i < 4; i++) {
      const t = 0.15 + i * 0.23;
      const x = 8 + (40 - 8) * t, y = 34 + (14 - 34) * t;
      d.thick(x, y, x - 5, y - 7, 2, c);
      d.thick(x, y, x + 5, y + 7, 2, c);
    }
  }],
  ["mod-super", "#6fe4ff", (d, c) => {
    d.thick(6, 24, 42, 24, 3, c);
    d.circ(24, 24, 8, "#0b2b38"); d.ring(24, 24, 8, c); d.ring(24, 24, 11, c + "88");
    d.circ(24, 24, 3, c);
  }],
  ["mod-long", "#9dff6f", (d, c) => {
    d.ring(24, 24, 17, c); d.ring(24, 24, 18, c);
    d.ring(24, 24, 8, c + "99");
    d.thick(24, 8, 24, 2, 2, c); d.thick(24, 40, 24, 46, 2, c);
    d.thick(8, 24, 2, 24, 2, c); d.thick(40, 24, 46, 24, 2, c);
  }],
  ["mod-kinetic", "#ffc44d", (d, c) => {
    d.thick(10, 38, 26, 22, 4, c);
    d.thick(26, 22, 22, 22, 3, c);
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.36;
      d.thick(28 + Math.cos(a) * 6, 20 + Math.sin(a) * 6, 28 + Math.cos(a) * 17, 20 + Math.sin(a) * 17, 2, c);
    }
  }],
  ["mod-reflect", "#c58bff", (d, c) => {
    d.thick(6, 30, 24, 12, 3, c);
    d.thick(24, 12, 42, 30, 3, c);
    d.thick(24, 12, 24, 44, 2, c + "77");
    d.arcDots(24, 30, 16, Math.PI, Math.PI * 2, 12, c, 1.4);
  }],
  ["mod-spool", "#ff9a3c", (d, c) => {
    for (let i = 0; i < 4; i++) d.ring(24, 24, 5 + i * 4, c + (i % 2 ? "aa" : "ff"));
    d.circ(24, 24, 3, c);
    d.thick(24, 24, 42, 10, 2, c);
  }],
  ["mod-plate", "#8fb6d6", (d, c) => {
    d.thick(24, 6, 40, 14, 3, c); d.thick(40, 14, 36, 36, 3, c);
    d.thick(36, 36, 24, 44, 3, c); d.thick(24, 44, 12, 36, 3, c);
    d.thick(12, 36, 8, 14, 3, c); d.thick(8, 14, 24, 6, 3, c);
    d.thick(24, 14, 24, 34, 2, c + "88");
    d.thick(14, 22, 34, 22, 2, c + "88");
  }],
  ["mod-servo", "#5affc0", (d, c) => {
    d.thick(12, 40, 24, 24, 4, c);
    d.thick(24, 24, 20, 24, 3, c);
    d.thick(24, 24, 38, 10, 4, c);
    d.circ(24, 24, 5, "#0b3227"); d.ring(24, 24, 5, c);
    d.circ(12, 40, 4, c); d.circ(38, 10, 4, c);
  }],
  ["mod-repeat", "#ffe066", (d, c) => {
    for (let i = 0; i < 3; i++) {
      d.thick(8 + i * 3, 14 + i * 8, 34 + i * 3, 14 + i * 8, 3, c);
      d.circ(37 + i * 3, 14 + i * 8, 3, c);
    }
  }],
  ["mod-siphon", "#ff6fd8", (d, c) => {
    d.thick(24, 8, 24, 26, 3, c);
    d.arcDots(24, 30, 13, Math.PI * 1.15, Math.PI * 1.85, 9, c, 2);
    d.circ(24, 30, 6, "#3a0c30"); d.ring(24, 30, 6, c);
    d.thick(18, 36, 30, 36, 2, c);
    d.thick(24, 34, 24, 42, 2, c);
  }],
  ["mod-snare", "#7cf2ff", (d, c) => {
    d.ring(24, 24, 15, c); d.ring(24, 24, 16, c + "aa");
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      d.thick(24 + Math.cos(a) * 15, 24 + Math.sin(a) * 15, 24 + Math.cos(a) * 8, 24 + Math.sin(a) * 8, 2, c + "cc");
    }
    d.circ(24, 24, 4, c);
  }],
  ["mod-flash", "#ff8a3c", (d, c) => {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      d.thick(24 + Math.cos(a) * 7, 24 + Math.sin(a) * 7, 24 + Math.cos(a) * (i % 2 ? 20 : 14), 24 + Math.sin(a) * (i % 2 ? 20 : 14), 2, c);
    }
    d.circ(24, 24, 7, c); d.circ(24, 24, 4, "#ffe6c8");
  }],
  ["mod-harm", "#a0ffd0", (d, c) => {
    for (let k = 0; k < 3; k++) {
      const y = 14 + k * 10;
      for (let i = 0; i < 30; i++) {
        const x = 8 + i;
        d.px(x, Math.round(y + Math.sin(i * 0.55 + k) * (4 - k)), c);
        d.px(x, Math.round(y + 1 + Math.sin(i * 0.55 + k) * (4 - k)), c);
      }
    }
  }],
  ["mod-ghost", "#cbb6ff", (d, c) => {
    d.ring(24, 22, 13, c);
    d.ring(24, 22, 14, c + "88");
    d.rect(11, 22, 26, 14, "#0a1018");
    for (let i = 0; i < 4; i++) d.thick(12 + i * 8, 22, 12 + i * 8, 36 - (i % 2) * 6, 2, c);
    d.circ(19, 20, 2, c); d.circ(29, 20, 2, c);
  }],
];
for (const [name, col, glyph] of MODICONS) {
  canvas(name, 48, 48, (d) => {
    d.blob(24, 24, 23, col, 10, 7);
    d.circ(24, 24, 22, "#0a1018");
    d.ring(24, 24, 22, col);
    d.ring(24, 24, 21, col + "77");
    glyph(d, col);
  });
}

/* -------------------------------------------------------- formation icons */

function formIcon(name, pts, col) {
  canvas(name, 48, 48, (d) => {
    d.circ(24, 24, 22, "#0a1018");
    d.ring(24, 24, 22, "#2b4657");
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      d.thick(a[0], a[1], b[0], b[1], 2, col + "cc");
    }
    for (let i = 0; i < pts.length; i++) {
      d.circ(pts[i][0], pts[i][1], i === 0 ? 4 : 3, i === 0 ? "#ffffff" : col);
    }
  });
}
formIcon("form-ring", [[24, 40], [10, 24], [24, 8], [38, 24]], "#5fe6ff");
formIcon("form-lance", [[24, 42], [20, 26], [24, 6], [28, 26]], "#9bf24d");
formIcon("form-guard", [[24, 36], [6, 26], [24, 16], [42, 26]], "#ffc44d");

/* ------------------------------------------------------------------- logo */

// stroke-font: each glyph is a list of segments on a 0..6 x 0..10 grid
const GLYPHS = {
  A: [[0, 10, 0, 3], [0, 3, 3, 0], [3, 0, 6, 3], [6, 3, 6, 10], [0, 6, 6, 6]],
  R: [[0, 10, 0, 0], [0, 0, 5, 0], [5, 0, 6, 1], [6, 1, 6, 4], [6, 4, 5, 5], [5, 5, 0, 5], [3, 5, 6, 10]],
  C: [[6, 1, 5, 0], [5, 0, 1, 0], [1, 0, 0, 1], [0, 1, 0, 9], [0, 9, 1, 10], [1, 10, 5, 10], [5, 10, 6, 9]],
  W: [[0, 0, 1, 10], [1, 10, 3, 4], [3, 4, 5, 10], [5, 10, 6, 0]],
  I: [[3, 0, 3, 10], [1, 0, 5, 0], [1, 10, 5, 10]],
  E: [[6, 0, 0, 0], [0, 0, 0, 10], [0, 10, 6, 10], [0, 5, 4, 5]],
};
canvas("logo", 760, 190, (d) => {
  const word = "ARCWIRE";
  const cellW = 84, cellH = 118, gap = 14;
  const totalW = word.length * cellW + (word.length - 1) * gap;
  const x0 = (760 - totalW) / 2, y0 = 40;
  const passes = [
    { off: 5, w: 13, c: "#0d3a52" },
    { off: 0, w: 9, c: "#2e9fc4" },
    { off: 0, w: 5, c: "#7fe9ff" },
    { off: 0, w: 2, c: "#ffffff" },
  ];
  for (const p of passes) {
    for (let i = 0; i < word.length; i++) {
      const g = GLYPHS[word[i]];
      const bx = x0 + i * (cellW + gap);
      for (const [ax, ay, bx2, by2] of g) {
        d.thick(bx + (ax / 6) * cellW + p.off, y0 + (ay / 10) * cellH + p.off,
          bx + (bx2 / 6) * cellW + p.off, y0 + (by2 / 10) * cellH + p.off, p.w, p.c);
      }
    }
  }
  // underline wire with four nodes
  const ly = y0 + cellH + 26;
  d.thick(x0 - 10, ly, x0 + totalW + 10, ly, 5, "#0d3a52");
  d.thick(x0 - 10, ly, x0 + totalW + 10, ly, 2, "#5fe6ff");
  for (let i = 0; i < 4; i++) {
    const x = x0 - 10 + (totalW + 20) * (i / 3);
    d.circ(x, ly, 8, "#0a1018");
    d.ring(x, ly, 8, "#5fe6ff");
    d.circ(x, ly, 4, i === 0 ? "#ffffff" : "#5fe6ff");
  }
});

/* ------------------------------------------------------------------- run */

const script = cmds.join("\n").replace(/--color=(#[0-9a-fA-F]+)/g, "--color='$1'");
fs.writeFileSync(path.join(WORK, "build.sh"), "set -e\n" + script + "\n");
console.log(`running ${cmds.length} draw operations…`);
execSync(`bash ${path.join(WORK, "build.sh")}`, { stdio: ["ignore", "ignore", "inherit"] });
console.log("art done →", OUT);
