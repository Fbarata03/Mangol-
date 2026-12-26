/**
 * All game audio is synthesised with the Web Audio API — no audio files to download (great for
 * slow connections) and no licensing issues: the radio music is original, generated live.
 *
 * Stations: Rádio Kuduro (fast, four-on-the-floor), Semba FM (plucked guitar arpeggios),
 * Kizomba Love (slow, heavy bass, soft pads). Plus engines, horns, crashes, footsteps and
 * ambience (city, waves, rain, thunder).
 */

type Station = { name: string; bpm: number; play: (t: number, step: number, bar: number) => void };

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12); // MIDI → Hz

export class GameAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private noise!: AudioBuffer;
  private city!: GainNode;
  private waves!: GainNode;
  private rain!: GainNode;
  private engine: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private stations: Station[] = [];
  station = -1;                     // -1 = off
  private nextStep = 0;
  private stepIdx = 0;
  private playing = -2;
  volume = 0.8;
  musicVolume = 0.5;

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.setVolumes(this.volume, this.musicVolume);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; brown = (brown + 0.02 * w) / 1.02; d[i] = i % 2 ? w : brown * 3.5; }

    this.city = this.loop(ctx, 'lowpass', 380);
    this.waves = this.loop(ctx, 'bandpass', 520);
    this.rain = this.loop(ctx, 'highpass', 2500);
    this.stations = [this.kuduro(), this.semba(), this.kizomba()];
  }

  setVolumes(master: number, music: number) {
    this.volume = master; this.musicVolume = music;
    if (!this.ctx) return;
    this.master.gain.value = master;
    this.music.gain.value = music * 0.55;
  }

  private loop(ctx: AudioContext, type: BiquadFilterType, freq: number) {
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(this.sfx);
    src.start();
    return g;
  }

  // ------------------------------------------------------------------ one-shot instruments
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  private tone(t: number, freq: number, dur: number, type: OscillatorType, vol: number, out: AudioNode, cutoff = 0, attack = 0.005) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    let node: AudioNode = o;
    if (cutoff) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.25), t + dur);
      o.connect(f); node = f;
    }
    node.connect(g).connect(out);
    this.env(g, t, vol, attack, dur);
    o.start(t); o.stop(t + attack + dur + 0.05);
  }
  private noiseHit(t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, out: AudioNode) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    s.connect(f).connect(g).connect(out);
    this.env(g, t, vol, 0.002, dur);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  private kick(t: number, vol = 0.9) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(g).connect(this.music);
    this.env(g, t, vol, 0.002, 0.28);
    o.start(t); o.stop(t + 0.35);
  }
  private snare(t: number, vol = 0.35) { this.noiseHit(t, 0.14, vol, 'bandpass', 1800, this.music); this.tone(t, 190, 0.08, 'triangle', vol * 0.5, this.music); }
  private hat(t: number, vol = 0.12) { this.noiseHit(t, 0.04, vol, 'highpass', 7000, this.music); }

  // ------------------------------------------------------------------ stations (original patterns)
  private kuduro(): Station {
    const chords = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]]; // Am F G Em
    return { name: 'Rádio Kuduro', bpm: 136, play: (t, s, bar) => {
      const ch = chords[bar % 4];
      if (s % 4 === 0) this.kick(t);
      if (s % 8 === 4 || s === 14) this.snare(t, 0.4);
      this.hat(t, s % 2 ? 0.07 : 0.11);
      if ([2, 6, 10, 11, 14].includes(s)) this.tone(t, NOTE(ch[0] - 24), 0.16, 'sawtooth', 0.22, this.music, 900);
      if ([0, 3, 6, 10, 12].includes(s)) for (const n of ch) this.tone(t, NOTE(n + 12), 0.09, 'square', 0.035, this.music, 3000);
      if (s === 15 && bar % 2) this.tone(t, NOTE(ch[2] + 24), 0.2, 'triangle', 0.08, this.music);
    } };
  }
  private semba(): Station {
    const chords = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]; // C G Am F
    return { name: 'Semba FM', bpm: 112, play: (t, s, bar) => {
      const ch = chords[bar % 4];
      if (s === 0 || s === 7 || s === 10) this.kick(t, 0.6);
      if (s === 4 || s === 12) this.snare(t, 0.18);
      this.hat(t, s % 2 ? 0.05 : 0.08); // shaker
      const arp = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2], ch[1], ch[0] + 12, ch[2]];
      if (s % 2 === 0) this.tone(t, NOTE(arp[(s / 2) % 8] + 12), 0.35, 'triangle', 0.09, this.music, 2600, 0.003); // plucked guitar
      if (s % 2 === 1 && Math.random() < 0.35) this.tone(t, NOTE(arp[(s + 3) % 8] + 12), 0.2, 'triangle', 0.05, this.music, 2600, 0.003);
      if (s === 0 || s === 6 || s === 8 || s === 14) this.tone(t, NOTE(ch[s === 6 || s === 14 ? 2 : 0] - 24), 0.3, 'sine', 0.3, this.music);
    } };
  }
  private kizomba(): Station {
    const chords = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 60, 64]]; // Dm Bb C Am
    return { name: 'Kizomba Love', bpm: 88, play: (t, s, bar) => {
      const ch = chords[bar % 4];
      if (s === 0 || s === 6 || s === 8) this.kick(t, 0.85);
      if (s === 4 || s === 12) this.noiseHit(t, 0.06, 0.18, 'bandpass', 3500, this.music); // rim
      if (s % 4 === 2) this.hat(t, 0.06);
      if (s === 0) {
        this.tone(t, NOTE(ch[0] - 24), 1.6, 'sine', 0.38, this.music, 0, 0.02);
        for (const n of ch) this.tone(t, NOTE(n), 2.2, 'sawtooth', 0.025, this.music, 1200, 0.3);
      }
      if (s === 10) this.tone(t, NOTE(ch[2] - 24), 0.5, 'sine', 0.3, this.music);
      if (s === 14 && bar % 2) this.tone(t, NOTE(ch[1] + 12), 0.6, 'triangle', 0.06, this.music, 0, 0.05);
    } };
  }

  /** R / R1: cycle stations. */
  nextStation(): string {
    if (!this.ctx) return '';
    this.station = this.station + 1 >= this.stations.length ? -1 : this.station + 1;
    return this.station < 0 ? '📻 Rádio desligada' : `📻 ${this.stations[this.station].name}`;
  }

  // ------------------------------------------------------------------ sfx
  horn(distance = 0) {
    if (!this.ctx) return;
    const v = Math.max(0, 1 - distance / 80) * 0.22;
    if (v <= 0.01) return;
    const t = this.ctx.currentTime;
    this.tone(t, 415, 0.45, 'square', v, this.sfx, 2500, 0.01);
    this.tone(t, 523, 0.45, 'square', v * 0.8, this.sfx, 2500, 0.01);
  }
  crash(strength: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseHit(t, 0.35, Math.min(0.9, strength / 12), 'lowpass', 900, this.sfx);
    this.noiseHit(t, 0.15, Math.min(0.5, strength / 20), 'highpass', 3000, this.sfx);
  }
  step() { if (this.ctx) this.noiseHit(this.ctx.currentTime, 0.05, 0.05, 'lowpass', 700, this.sfx); }
  thunder() { if (this.ctx) this.noiseHit(this.ctx.currentTime + 0.4 + Math.random(), 2.5, 0.6, 'lowpass', 160, this.sfx); }
  jingle(good: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    (good ? [72, 76, 79, 84] : [67, 63, 60]).forEach((n, i) => this.tone(t + i * 0.12, NOTE(n), 0.3, 'triangle', 0.15, this.sfx));
  }
  click() { if (this.ctx) this.tone(this.ctx.currentTime, 900, 0.04, 'triangle', 0.05, this.sfx); }

  setEngine(on: boolean, speed: number, throttle: number, pitch = 1) {
    if (!this.ctx) return;
    if (on && !this.engine) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      const sub = ctx.createOscillator(); sub.type = 'square';
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600;
      const gain = ctx.createGain(); gain.gain.value = 0;
      osc.connect(filter); sub.connect(filter); filter.connect(gain).connect(this.sfx);
      osc.start(); sub.start();
      this.engine = { osc, sub, gain, filter };
    }
    if (!this.engine) return;
    const e = this.engine, t = this.ctx.currentTime;
    if (!on) { e.gain.gain.setTargetAtTime(0, t, 0.1); return; }
    // Fake gearbox: rpm climbs within each "gear" then drops.
    const gear = Math.min(4, Math.floor(speed / 9));
    const rpm = 0.25 + ((speed - gear * 9) / 9) * 0.75 * (gear < 4 ? 1 : 1.3);
    const f = (38 + rpm * 70 + gear * 6) * pitch;
    e.osc.frequency.setTargetAtTime(f, t, 0.05);
    e.sub.frequency.setTargetAtTime(f / 2, t, 0.05);
    e.filter.frequency.setTargetAtTime(400 + Math.abs(throttle) * 1400 + speed * 12, t, 0.08);
    e.gain.gain.setTargetAtTime(0.05 + Math.abs(throttle) * 0.07, t, 0.08);
  }

  /** Ambience levels + music scheduler. Call every frame. */
  update(amb: { day: number; nearWater: number; rain: number; inVehicle: boolean; menu: boolean }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.city.gain.setTargetAtTime(0.03 + amb.day * 0.05, t, 0.5);
    this.waves.gain.setTargetAtTime(amb.nearWater * (0.08 + Math.sin(t * 0.6) * 0.04), t, 0.3);
    this.rain.gain.setTargetAtTime(amb.rain * 0.12, t, 0.5);

    // Menu plays Semba softly; in-game the radio only plays inside vehicles (like a car radio).
    const want = amb.menu ? 1 : amb.inVehicle ? this.station : -1;
    if (want !== this.playing) { this.playing = want; this.nextStep = t + 0.05; this.stepIdx = 0; }
    if (want < 0) return;
    const st = this.stations[want];
    const stepTime = 60 / st.bpm / 4;
    // Schedule ~200 ms ahead for glitch-free timing.
    while (this.nextStep < t + 0.2) {
      if (this.nextStep < t - 0.1) this.nextStep = t; // tab was hidden: resync
      st.play(this.nextStep, this.stepIdx % 16, Math.floor(this.stepIdx / 16));
      this.stepIdx++;
      this.nextStep += stepTime;
    }
  }
}
