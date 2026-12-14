// Web Audio Synth Monitor, Metronome & Score Playback Engine
import { midiToHz } from './theory.js';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.voices = new Map();
    this.enabled = true;
    this.timers = [];
    this.playing = false;
  }

  async boot() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (e) {}
    }
    return this.ctx;
  }

  async click(accent = false, clickEnabled = true) {
    if (!clickEnabled) return;
    const ctx = await this.boot();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1100 : 740, t);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.04);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 0.2 : 0.11, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  async noteOn(midi, vel = 0.8) {
    if (!this.enabled) return;
    this.noteOff(midi);
    const ctx = await this.boot();
    const t = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const amp = ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    const hz = midiToHz(midi);
    osc1.frequency.setValueAtTime(hz, t);
    osc2.frequency.setValueAtTime(hz * 1.0015, t);

    const sawGain = ctx.createGain();
    sawGain.gain.value = 0.22;

    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(2100, t);

    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(0.18 * Math.max(0.2, vel), t + 0.01);

    osc1.connect(flt);
    osc2.connect(sawGain);
    sawGain.connect(flt);
    flt.connect(amp);
    amp.connect(ctx.destination);

    osc1.start(t);
    osc2.start(t);
    this.voices.set(midi, { osc1, osc2, amp });
  }

  noteOff(midi) {
    const v = this.voices.get(midi);
    if (!v || !this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      v.amp.gain.cancelScheduledValues(t);
      v.amp.gain.setValueAtTime(Math.max(0.0001, v.amp.gain.value), t);
      v.amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      v.osc1.stop(t + 0.1);
      v.osc2.stop(t + 0.1);
    } catch (e) {}
    this.voices.delete(midi);
  }

  stopPlayback(onStopCallback) {
    this.playing = false;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    Array.from(this.voices.keys()).forEach((m) => this.noteOff(m));
    if (onStopCallback) onStopCallback();
  }
}
