// 효과음: 음원 파일 없이 Web Audio 로 합성. 첫 터치/키 입력 뒤에 켜짐.
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rattle: { gain: GainNode } | null = null;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem("lantern-muted") === "1";
    } catch {
      /* 무시 */
    }
    const unlock = () => {
      this.ensure();
      removeEventListener("pointerdown", unlock);
      removeEventListener("keydown", unlock);
    };
    addEventListener("pointerdown", unlock);
    addEventListener("keydown", unlock);
  }

  private ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return this.ctx;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.7;
    try {
      localStorage.setItem("lantern-muted", this.muted ? "1" : "0");
    } catch {
      /* 무시 */
    }
    return this.muted;
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(this.master!);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  private noiseBurst(start: number, dur: number, f0: number, f1: number, vol: number, q = 1.2) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, start);
    bp.frequency.exponentialRampToValueAtTime(f1, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }

  // 손님 안내 완료: 맑은 종소리
  bell() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [f, v] of [[880, 0.28], [1320, 0.14], [2210, 0.07]]) this.tone(f, t, 1.6, "sine", v);
  }
  // 손님 탑승: 두 음
  chime() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(660, t, 0.25, "triangle", 0.2);
    this.tone(990, t + 0.12, 0.35, "triangle", 0.2);
  }
  // 문 열림: 나무 삐걱
  door() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(t, 0.55, 300, 1100, 0.35, 6);
    this.tone(140, t, 0.4, "sawtooth", 0.04);
  }
  // 나무통 던짐: 휙
  whoosh() {
    const ctx = this.ensure();
    if (!ctx) return;
    this.noiseBurst(ctx.currentTime, 0.35, 2400, 400, 0.35, 0.8);
  }
  // 발소리
  step() {
    const ctx = this.ensure();
    if (!ctx) return;
    this.noiseBurst(ctx.currentTime, 0.07, 500, 200, 0.12, 0.9);
  }
  // 시작·완료 팡파르
  fanfare(final = false) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = final ? [523, 659, 784, 1047, 1319] : [523, 784];
    notes.forEach((f, i) => this.tone(f, t + i * 0.13, 0.5, "triangle", 0.18));
  }
  // 인력거 바퀴 소리: 속도에 따라 커짐
  setRattle(speed: number) {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    if (!this.rattle) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 260;
      bp.Q.value = 2.5;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(bp).connect(gain).connect(this.master!);
      src.start();
      this.rattle = { gain };
    }
    const v = Math.min(1, Math.abs(speed) / 9) * 0.22;
    this.rattle.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.1);
  }
}
