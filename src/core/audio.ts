import { audioBuffers, loadMusic } from "./assets";
import { clamp } from "./math";

/** Thin WebAudio mixer: positional one-shots with voice budgeting, plus a music bed
 *  that crossfades between tracks and ducks under big events. */
export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  private musicGain: GainNode | null = null;
  private musicSrc: AudioBufferSourceNode | null = null;
  private musicName = "";
  private lastPlay: Record<string, number> = {};
  private voices = 0;
  sfxVolume = 0.85;
  musicVolume = 0.6;
  listener = { x: 0, y: 0, range: 1500 };
  ready = false;

  async init() {
    if (this.ctx) return;
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
    this.ctx = new Ctor();
    this.master = this.ctx!.createGain();
    this.master.gain.value = 1;
    this.master.connect(this.ctx!.destination);
    this.sfxBus = this.ctx!.createGain();
    this.sfxBus.gain.value = this.sfxVolume;
    this.musicBus = this.ctx!.createGain();
    this.musicBus.gain.value = this.musicVolume;
    const comp = this.ctx!.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 7;
    comp.attack.value = 0.004; comp.release.value = 0.22;
    this.sfxBus.connect(comp); comp.connect(this.master);
    this.musicBus.connect(this.master);
    this.ready = true;
  }

  resume() { this.ctx?.resume(); }

  setSfxVolume(v: number) { this.sfxVolume = v; if (this.sfxBus) this.sfxBus.gain.value = v; }
  setMusicVolume(v: number) { this.musicVolume = v; if (this.musicBus) this.musicBus.gain.value = v; }

  /** Play a one-shot. x/y in world space (omit for UI sounds). */
  play(name: string, opts: { x?: number; y?: number; vol?: number; rate?: number; throttle?: number } = {}) {
    const ctx = this.ctx;
    const buf = audioBuffers[name];
    if (!ctx || !buf || this.voices > 26) return;
    const now = ctx.currentTime;
    const th = opts.throttle ?? 0.035;
    if (this.lastPlay[name] !== undefined && now - this.lastPlay[name] < th) return;
    this.lastPlay[name] = now;

    let vol = opts.vol ?? 1;
    let pan = 0;
    if (opts.x !== undefined && opts.y !== undefined) {
      const dx = opts.x - this.listener.x, dy = opts.y - this.listener.y;
      const d = Math.hypot(dx, dy);
      if (d > this.listener.range) return;
      vol *= Math.pow(1 - d / this.listener.range, 1.6);
      pan = clamp(dx / (this.listener.range * 0.55), -1, 1);
      if (vol < 0.012) return;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = vol;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(g); g.connect(p); p.connect(this.sfxBus);
    this.voices++;
    src.onended = () => { this.voices--; };
    src.start();
  }

  async playMusic(name: string, fade = 1.4, vol = 1) {
    if (!this.ctx || this.musicName === name) return;
    this.musicName = name;
    const buf = await loadMusic(this.ctx, name);
    if (!buf || this.musicName !== name) return;
    this.stopMusic(fade);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(vol, this.ctx.currentTime + fade);
    src.connect(g); g.connect(this.musicBus);
    src.start();
    this.musicSrc = src; this.musicGain = g;
  }

  stopMusic(fade = 1.0) {
    if (!this.ctx || !this.musicSrc || !this.musicGain) return;
    const src = this.musicSrc, g = this.musicGain;
    g.gain.cancelScheduledValues(this.ctx.currentTime);
    g.gain.setValueAtTime(g.gain.value, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + fade);
    setTimeout(() => { try { src.stop(); } catch { /* already stopped */ } }, fade * 1000 + 60);
    this.musicSrc = null; this.musicGain = null;
  }

  fadeOutAll(fade = 0.6) { this.musicName = ""; this.stopMusic(fade); }

  /** A continuously looping layer (the wire whirl), gain-controlled per frame. */
  private loops: Record<string, { src: AudioBufferSourceNode; gain: GainNode }> = {};
  loop(name: string, amount: number, rate = 1) {
    const ctx = this.ctx;
    const buf = audioBuffers[name];
    if (!ctx || !buf) return;
    let l = this.loops[name];
    if (!l) {
      if (amount <= 0.001) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g); g.connect(this.sfxBus);
      try { src.start(); } catch { return; }
      l = { src, gain: g };
      this.loops[name] = l;
    }
    l.src.playbackRate.value = rate;
    l.gain.gain.setTargetAtTime(clamp(amount, 0, 1), ctx.currentTime, 0.05);
  }

  stopLoops() {
    for (const k of Object.keys(this.loops)) {
      const l = this.loops[k];
      try { l.gain.gain.cancelScheduledValues(this.ctx!.currentTime); l.gain.gain.value = 0; l.src.stop(); } catch { /* already gone */ }
      delete this.loops[k];
    }
  }

  /** Momentarily push the music down so a big hit reads. */
  duck(amount = 0.45, hold = 0.35) {
    if (!this.ctx || !this.musicBus) return;
    const t = this.ctx.currentTime;
    const g = this.musicBus.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(this.musicVolume * amount, t + 0.05);
    g.linearRampToValueAtTime(this.musicVolume, t + 0.05 + hold);
  }
}

export const audio = new Audio();
