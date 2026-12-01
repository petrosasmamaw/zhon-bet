/**
 * Zhon Bet sound engine — Web Audio API, zero dependencies.
 * SkyJet uses a layered, procedurally synthesised turbofan:
 *   rumble (sub noise) + roar (band-limited noise) + turbine whine (detuned oscillators) + exhaust hiss
 *   + a rising thrust tone, take-off whoosh, multiplier chimes and an original synthwave music loop.
 */

type JetLayer = { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode };
type JetMix = { rumble: number; roar: number; roarF: number; hiss: number; whine: number; whineF: number; thrust: number; thrustF: number };

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private jet: {
    out: GainNode; verb: ConvolverNode; rumble: JetLayer; roar: JetLayer; hiss: JetLayer;
    whineA: OscillatorNode; whineB: OscillatorNode; whineGain: GainNode; lfo: OscillatorNode;
    thrustA: OscillatorNode; thrustB: OscillatorNode; thrustF: BiquadFilterNode; thrustGain: GainNode;
  } | null = null;
  private irBuf: AudioBuffer | null = null;
  private jetMounted = false;
  private jetState: 'off' | 'idle' | 'flying' = 'off';
  public enabled: boolean = true;
  public volume: number = 0.5;

  constructor() {
    if (typeof window === 'undefined') return;
    // Browsers block audio until a user gesture: unlock on the first one.
    const unlock = () => {
      this.init();
      if (this.ctx?.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // Stay quiet while the tab is in the background
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else this.ctx.resume().catch(() => {});
    });
  }

  private init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 1 : 0;
        this.master.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !document.hidden) {
      this.ctx.resume().catch(() => {});
    }
  }

  /** Destination for every sound (goes through the mute gain). */
  private get out(): AudioNode {
    return this.master ?? this.ctx!.destination;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.jet && this.ctx) this.jet.out.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    if (this.music && this.ctx) this.music.out.gain.setTargetAtTime(this.musicLevel(), this.ctx.currentTime, 0.05);
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (enabled) this.init();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, 0.04);
  }

  /* ---------------- SkyJet engine ---------------- */

  private noise(): AudioBuffer {
    if (this.noiseBuf) return this.noiseBuf;
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    // Pink-ish noise (Paul Kellet filter): fuller and less harsh than white noise
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    this.noiseBuf = buf;
    return buf;
  }

  /** Algorithmic stereo hall impulse (no audio files needed). */
  private reverbIR(): AudioBuffer {
    if (this.irBuf) return this.irBuf;
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 2.2);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.irBuf = buf;
    return buf;
  }

  private noiseLayer(type: BiquadFilterType, freq: number, q: number, dest: AudioNode): JetLayer {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(dest);
    src.start(0, Math.random() * 2.5);
    return { src, gain, filter };
  }

  private buildJet() {
    if (this.jet || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    out.connect(comp).connect(this.master);

    // shared hall for chimes / whoosh
    const verb = ctx.createConvolver();
    verb.buffer = this.reverbIR();
    const verbGain = ctx.createGain();
    verbGain.gain.value = 0.35;
    verb.connect(verbGain).connect(out);

    const rumble = this.noiseLayer('lowpass', 110, 0.7, out);
    const roar = this.noiseLayer('bandpass', 380, 0.6, out);
    const hiss = this.noiseLayer('highpass', 3500, 0.5, out);

    const whineGain = ctx.createGain();
    whineGain.gain.value = 0;
    const whineFilter = ctx.createBiquadFilter();
    whineFilter.type = 'bandpass';
    whineFilter.frequency.value = 2000;
    whineFilter.Q.value = 0.8;
    whineGain.connect(whineFilter).connect(out);
    const whineA = ctx.createOscillator();
    const whineB = ctx.createOscillator();
    whineA.type = 'sine';
    whineB.type = 'triangle';
    whineA.frequency.value = 820;
    whineB.frequency.value = 826;
    const lfo = ctx.createOscillator();
    const lfoAmt = ctx.createGain();
    lfo.frequency.value = 5.5;
    lfoAmt.gain.value = 6;
    lfo.connect(lfoAmt);
    lfoAmt.connect(whineA.frequency);
    lfoAmt.connect(whineB.frequency);
    whineA.connect(whineGain);
    whineB.connect(whineGain);

    // Rising "thrust" tone: two detuned saws through a resonant low-pass — pitch climbs with the multiplier
    const thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;
    const thrustF = ctx.createBiquadFilter();
    thrustF.type = 'lowpass';
    thrustF.frequency.value = 500;
    thrustF.Q.value = 7;
    thrustGain.connect(thrustF).connect(out);
    thrustF.connect(verb);
    const thrustA = ctx.createOscillator();
    const thrustB = ctx.createOscillator();
    thrustA.type = 'sawtooth'; thrustB.type = 'sawtooth';
    thrustA.frequency.value = 82; thrustB.frequency.value = 82;
    thrustB.detune.value = 11;
    thrustA.connect(thrustGain); thrustB.connect(thrustGain);
    lfoAmt.connect(thrustB.detune);

    for (const o of [whineA, whineB, lfo, thrustA, thrustB]) o.start();
    this.jet = { out, verb, rumble, roar, hiss, whineA, whineB, whineGain, lfo, thrustA, thrustB, thrustF, thrustGain };
  }

  /** Glide every engine layer to a target mix over roughly `t` seconds. */
  private jetTo(p: JetMix, t: number) {
    if (!this.jet || !this.ctx) return;
    const now = this.ctx.currentTime;
    const tc = Math.max(0.01, t / 3);
    const j = this.jet;
    j.rumble.gain.gain.setTargetAtTime(p.rumble, now, tc);
    j.roar.gain.gain.setTargetAtTime(p.roar, now, tc);
    j.roar.filter.frequency.setTargetAtTime(p.roarF, now, tc);
    j.hiss.gain.gain.setTargetAtTime(p.hiss, now, tc);
    j.whineGain.gain.setTargetAtTime(p.whine, now, tc);
    j.whineA.frequency.setTargetAtTime(p.whineF, now, tc);
    j.whineB.frequency.setTargetAtTime(p.whineF * 1.007, now, tc);
    j.thrustGain.gain.setTargetAtTime(p.thrust, now, tc);
    j.thrustA.frequency.setTargetAtTime(p.thrustF, now, tc);
    j.thrustB.frequency.setTargetAtTime(p.thrustF, now, tc);
    j.thrustF.frequency.setTargetAtTime(p.thrustF * 5.5, now, tc);
  }

  /* ---------------- SkyJet music: original procedural synthwave loop ---------------- */

  public musicOn: boolean = (() => { try { return localStorage.getItem('skyjet_music') !== '0'; } catch { return true; } })();
  private music: { input: GainNode; filter: BiquadFilterNode; out: GainNode; timer: number; next: number; step: number } | null = null;
  private intensity = 0; // 0 idle · 0.5 countdown · 1 flying
  private musicLevel() { return this.musicOn ? this.volume * 0.5 : 0; }

  public setMusic(on: boolean) {
    this.musicOn = on;
    try { localStorage.setItem('skyjet_music', on ? '1' : '0'); } catch { /* storage blocked */ }
    if (on && this.jetMounted) this.startMusic();
    if (this.music && this.ctx) this.music.out.gain.setTargetAtTime(this.musicLevel(), this.ctx.currentTime, 0.2);
  }

  private startMusic() {
    if (this.music || !this.ctx || !this.master || !this.musicOn) return;
    const ctx = this.ctx;
    const input = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 2400; filter.Q.value = 0.6;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(this.musicLevel(), ctx.currentTime, 0.8);
    const verb = ctx.createConvolver();
    verb.buffer = this.reverbIR();
    const wet = ctx.createGain(); wet.gain.value = 0.3;
    input.connect(filter);
    input.connect(verb).connect(wet).connect(filter);
    filter.connect(out).connect(this.master);
    const m = { input, filter, out, timer: 0, next: ctx.currentTime + 0.1, step: 0 };
    m.timer = window.setInterval(() => this.schedule(), 25);
    this.music = m;
  }

  private stopMusic() {
    const m = this.music;
    this.music = null;
    if (!m || !this.ctx) return;
    clearInterval(m.timer);
    m.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    setTimeout(() => m.out.disconnect(), 600);
  }

  private static readonly BPM = 112;
  // i – VI – III – VII in A minor: [bass midi, pad tones]
  private static readonly CHORDS: [number, number[]][] = [[45, [57, 60, 64]], [41, [53, 57, 60]], [48, [55, 60, 64]], [43, [55, 59, 62]]];
  private static hz(midi: number) { return 440 * Math.pow(2, (midi - 69) / 12); }

  private schedule() {
    const m = this.music, ctx = this.ctx;
    if (!m || !ctx) return;
    const sixteenth = 60 / AudioEngine.BPM / 4;
    if (m.next < ctx.currentTime - 0.2) m.next = ctx.currentTime + 0.05; // tab was asleep
    while (m.next < ctx.currentTime + 0.15) {
      const st = m.step % 16;
      const bar = Math.floor(m.step / 16) % 4;
      const [bass, tones] = AudioEngine.CHORDS[bar];
      const t = m.next, I = this.intensity;

      if (st === 0) this.pad(tones, t, sixteenth * 16);
      if ([0, 3, 6, 8, 11, 14].includes(st)) this.pluck(AudioEngine.hz(bass), t, 0.22, 'triangle', 0.16 + I * 0.06, 700 + I * 900);
      // arpeggio: 8ths when idle, 16ths in flight
      if (I >= 1 || st % 2 === 0) {
        const n = tones[(m.step >> (I >= 1 ? 0 : 1)) % 3] + (st >= 8 ? 24 : 12);
        this.pluck(AudioEngine.hz(n), t, 0.16, 'square', 0.028 + I * 0.012, 1600 + I * 2400);
      }
      if (I >= 1 && st % 4 === 0) this.kick(t, 0.5);            // four-on-the-floor in flight
      else if (I >= 0.5 && I < 1 && st % 8 === 0) this.kick(t, 0.3); // heartbeat during countdown
      if (I >= 1 && st % 4 === 2) this.hat(t, 0.09);
      if (I >= 1 && st % 2 === 1) this.hat(t, 0.035);
      if (I >= 1 && (st === 4 || st === 12)) this.snare(t);

      m.next += sixteenth;
      m.step++;
    }
  }

  private pad(tones: number[], t: number, dur: number) {
    const ctx = this.ctx!, m = this.music!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.6);
    g.gain.setValueAtTime(0.05, t + dur - 0.4);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.3);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900 + this.intensity * 700;
    g.connect(f).connect(m.input);
    for (const n of tones) for (const det of [-8, 8]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = AudioEngine.hz(n); o.detune.value = det;
      o.connect(g); o.start(t); o.stop(t + dur + 0.35);
    }
  }

  private pluck(freq: number, t: number, dur: number, type: OscillatorType, vol: number, cutoff: number) {
    const ctx = this.ctx!, m = this.music!;
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.2), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(m.input);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private kick(t: number, vol: number) {
    const ctx = this.ctx!, m = this.music!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(m.input);
    o.start(t); o.stop(t + 0.32);
  }

  private hat(t: number, vol: number) {
    const ctx = this.ctx!, m = this.music!;
    const s = ctx.createBufferSource(); s.buffer = this.noise();
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f).connect(g).connect(m.input);
    s.start(t, Math.random() * 2); s.stop(t + 0.06);
  }

  private snare(t: number) {
    const ctx = this.ctx!, m = this.music!;
    const s = ctx.createBufferSource(); s.buffer = this.noise();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(f).connect(g).connect(m.input);
    s.start(t, Math.random() * 2); s.stop(t + 0.18);
  }

  private setIntensity(i: number) {
    this.intensity = i;
    if (this.music && this.ctx) this.music.filter.frequency.setTargetAtTime(i >= 1 ? 9000 : i > 0 ? 4000 : 2400, this.ctx.currentTime, 0.4);
  }

  /* ---------------- SkyJet one-shots ---------------- */

  /** Take-off: filtered-noise whoosh sweeping up, plus a sub thump. */
  private whoosh() {
    if (!this.jet || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    s.connect(f).connect(g);
    g.connect(this.jet.out); g.connect(this.jet.verb);
    s.start(t, Math.random()); s.stop(t + 1.5);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.35);
    og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(og).connect(this.jet.out); o.start(t); o.stop(t + 0.42);
  }

  private static readonly MILES = [2, 3, 5, 10, 20, 50, 100, 250, 500, 1000];
  private static readonly MILE_SEMIS = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
  private nextMile = 0;

  /** Glassy bell when the multiplier passes 2x, 3x, 5x, 10x … — each one a step higher. */
  private chime(idx: number) {
    if (!this.jet || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const base = 880 * Math.pow(2, AudioEngine.MILE_SEMIS[Math.min(idx, 9)] / 12);
    [[1, 0.16], [2.76, 0.05], [5.4, 0.02]].forEach(([mul, v], k) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = base * mul;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (k ? 0.5 : 1.2));
      o.connect(g); g.connect(this.jet!.out); g.connect(this.jet!.verb);
      o.start(t); o.stop(t + 1.25);
    });
  }

  /** SkyJet opened: the engine + music only exist while the game is on screen. */
  public jetMount() {
    this.jetMounted = true;
    this.init();
    this.buildJet();
    this.startMusic();
  }

  /** SkyJet closed: fade out and release the engine. */
  public jetUnmount() {
    this.jetMounted = false;
    this.jetState = 'off';
    this.stopMusic();
    const j = this.jet;
    this.jet = null;
    if (!j || !this.ctx) return;
    j.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => {
      for (const n of [j.rumble.src, j.roar.src, j.hiss.src, j.whineA, j.whineB, j.lfo, j.thrustA, j.thrustB]) {
        try { n.stop(); } catch { /* already stopped */ }
      }
      j.out.disconnect();
    }, 300);
  }

  /** Waiting on the runway: soft idle that spools up in the final seconds. */
  public jetIdle(timeRemaining: number) {
    if (!this.jetMounted) return;
    this.init();
    this.buildJet();
    this.startMusic();
    const fromSilence = this.jetState !== 'idle';
    this.jetState = 'idle';
    const spool = Math.max(0, Math.min(1, (2.5 - timeRemaining) / 2.5)); // 0 → 1 over the last 2.5 s
    this.setIntensity(spool > 0 ? 0.5 : 0);
    this.jetTo({
      rumble: 0.16 + spool * 0.25,
      roar: 0.07 + spool * 0.2,
      roarF: 320 + spool * 380,
      hiss: 0.01 + spool * 0.03,
      whine: 0.015 + spool * 0.02,
      whineF: 820 + spool * 700,
      thrust: spool * 0.03,
      thrustF: 60 + spool * 22
    }, fromSilence ? 1.5 : 0.8);
  }

  /** Takeoff and climb: thrust and pitch rise with the multiplier. */
  public jetThrottle(multiplier: number) {
    if (!this.jetMounted) return;
    this.init();
    this.buildJet();
    const takeoff = this.jetState !== 'flying';
    this.jetState = 'flying';
    if (takeoff) { this.whoosh(); this.nextMile = 0; this.setIntensity(1); }
    let hit = -1;
    while (this.nextMile < AudioEngine.MILES.length && multiplier >= AudioEngine.MILES[this.nextMile]) hit = this.nextMile++;
    if (hit >= 0 && !takeoff) this.chime(hit);
    const k = Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(50)); // 1x → 0, 50x → 1
    this.jetTo({
      rumble: 0.45 - k * 0.12,
      roar: 0.32 + k * 0.12,
      roarF: 900 + k * 900,
      hiss: 0.06 + k * 0.05,
      whine: 0.03 + k * 0.02,
      whineF: 1700 + k * 1600,
      thrust: 0.05 + k * 0.03,
      thrustF: Math.min(520, 82 * Math.pow(multiplier, 0.38))
    }, takeoff ? 1.4 : 0.25);
  }

  /** Engine flame-out on crash: pitch dives, layers die away. */
  public jetCut() {
    if (!this.jet || !this.ctx) return;
    this.jetState = 'off';
    const now = this.ctx.currentTime;
    const j = this.jet;
    for (const g of [j.rumble.gain, j.roar.gain, j.hiss.gain, j.whineGain]) g.gain.setTargetAtTime(0, now, 0.12);
    j.thrustGain.gain.setTargetAtTime(0, now + 0.15, 0.2);
    j.thrustA.frequency.setTargetAtTime(35, now, 0.25);
    j.thrustB.frequency.setTargetAtTime(35, now, 0.25);
    j.whineA.frequency.setTargetAtTime(300, now, 0.4);
    j.whineB.frequency.setTargetAtTime(300, now, 0.4);
  }

  // Crash: blast + sub drop + metal crunch, music muffles for a moment
  public playCrash() {
    this.jetCut();
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const dest = this.jet?.out ?? this.out;
    this.intensity = 0;
    if (this.music) {
      this.music.filter.frequency.setTargetAtTime(350, now, 0.05);
      this.music.filter.frequency.setTargetAtTime(2400, now + 1.6, 0.6);
    }

    const blast = ctx.createBufferSource(); blast.buffer = this.noise();
    const bf = ctx.createBiquadFilter(); bf.type = 'lowpass';
    bf.frequency.setValueAtTime(1400, now); bf.frequency.exponentialRampToValueAtTime(60, now + 1);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(1.4, now); bg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    blast.connect(bf).connect(bg).connect(dest);
    if (this.jet) bg.connect(this.jet.verb);
    blast.start(now, Math.random()); blast.stop(now + 1.15);

    const crunch = ctx.createBufferSource(); crunch.buffer = this.noise();
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 2200; cf.Q.value = 3;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.6, now); cg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    crunch.connect(cf).connect(cg).connect(dest);
    crunch.start(now, Math.random()); crunch.stop(now + 0.3);

    const sub = ctx.createOscillator(), sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, now); sub.frequency.exponentialRampToValueAtTime(24, now + 0.8);
    sg.gain.setValueAtTime(0.9, now); sg.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    sub.connect(sg).connect(dest);
    sub.start(now); sub.stop(now + 0.9);
  }

  // Cashout success chime
  public playCashout() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6 arpeggio

    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.05);

      gain.gain.setValueAtTime(0, now + idx * 0.05);
      gain.gain.linearRampToValueAtTime(this.volume * 0.25, now + idx * 0.05 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + 0.25);

      osc.connect(gain);
      gain.connect(this.out);

      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.26);
    });
  }

  // Bet Placed Tech Click
  public playBet() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.06);

    gain.gain.setValueAtTime(this.volume * 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  // Chicken Safe Step Chime
  public playChickenStep(stepIndex: number = 0) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const baseFreq = 440 + Math.min(600, stepIndex * 28);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.09);

    gain.gain.setValueAtTime(this.volume * 0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  // Chicken Trap Zap/Sizzle
  public playChickenZap() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(60, now + 0.35);

    gain.gain.setValueAtTime(this.volume * 0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  // Chicken Complete Run / Big Win Fanfare
  public playChickenWin() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const chords = [
      [523.25, 659.25, 783.99], // C
      [587.33, 739.99, 880.00], // D
      [659.25, 830.61, 987.77], // E
      [783.99, 987.77, 1174.66] // G
    ];

    chords.forEach((chord, i) => {
      if (!this.ctx) return;
      chord.forEach((freq) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.12);

        gain.gain.setValueAtTime(0, now + i * 0.12);
        gain.gain.linearRampToValueAtTime(this.volume * 0.15, now + i * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.35);

        osc.connect(gain);
        gain.connect(this.out);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.36);
      });
    });
  }

  // Countdown Beep (3, 2, 1...)
  public playCountdownTick(isFinal: boolean = false) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFinal ? 960 : 580, now);

    gain.gain.setValueAtTime(this.volume * 0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}

export const audio = new AudioEngine();
