// Tiny synthesized sound set for OpenPlay (WebAudio oscillators — no audio files, nothing third-party).
let ctx: AudioContext | null = null;
let enabled = true;

export const setSfxEnabled = (on: boolean) => { enabled = on; };

function tone(freq: number, ms: number, type: OscillatorType = 'sine', gain = 0.08, slideTo?: number, delay = 0) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime + delay / 1000;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + ms / 1000);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + ms / 1000 + 0.02);
  } catch { /* audio unavailable */ }
}

export const sfx = {
  click: () => tone(660, 60, 'triangle', 0.05),
  bet: () => tone(520, 90, 'triangle', 0.07, 780),
  spin: () => tone(220, 160, 'sawtooth', 0.03, 440),
  stop: () => tone(180, 70, 'square', 0.035),
  tick: () => tone(900, 30, 'square', 0.025),
  win: () => { tone(660, 120, 'triangle', 0.08); tone(880, 160, 'triangle', 0.08, undefined, 110); tone(1320, 220, 'triangle', 0.07, undefined, 240); },
  bigWin: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 240, 'triangle', 0.08, undefined, i * 110)),
  lose: () => tone(300, 260, 'sine', 0.06, 120),
  hop: () => tone(400, 120, 'sine', 0.07, 700),
  splash: () => tone(160, 380, 'sawtooth', 0.05, 60),
  coin: () => tone(1200, 90, 'triangle', 0.06, 1600),
  feature: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 180, 'square', 0.04, undefined, i * 90))
};
