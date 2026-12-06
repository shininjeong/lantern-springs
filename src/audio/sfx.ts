// 효과음: 음원 파일 없이 Web Audio 로 합성. 첫 터치/키 입력 뒤에 켜짐.
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rattle: { gain: GainNode } | null = null;
  private bgm: { gain: GainNode; timer: number; next: number; step: number; note: number } | null = null;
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
  // 등불 모음: 맑은 두 음
  pickup() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(1175, t, 0.18, "sine", 0.16);
    this.tone(1568, t + 0.07, 0.3, "sine", 0.14);
  }
  // 덜컹: 둔탁한 소리
  bump() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(t, 0.2, 260, 90, 0.4, 1.5);
    this.tone(90, t, 0.18, "triangle", 0.12);
  }
  // 불꽃 터짐: 쿵 + 타닥타닥
  boom() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(t, 0.9, 180, 50, 0.5, 0.7);
    for (let i = 0; i < 6; i++) this.noiseBurst(t + 0.25 + Math.random() * 0.6, 0.05, 4000, 2500, 0.08, 2);
  }

  // 배경 음악: 오음계(라·도·레·미·솔) 가야금 느낌 뜯는 소리 + 낮은 울림. 판 하는 동안만.
  startBgm() {
    const ctx = this.ensure();
    if (!ctx || this.bgm) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 1.5);
    gain.connect(this.master!);
    const bgm = { gain, timer: 0, next: ctx.currentTime + 0.2, step: 0, note: 4 };
    const scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];
    const beat = 0.34; // 8분음표 길이(초)
    const pluck = (f: number, t: number, vol: number) => {
      for (const [mul, type, v, d] of [[1, "triangle", 1, 1.4], [2, "sine", 0.35, 0.7]] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f * mul * 1.01, t);
        o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.08); // 살짝 꺾이는 농현 느낌
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol * v, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(gain);
        o.start(t);
        o.stop(t + d + 0.05);
      }
    };
    const tick = () => {
      while (bgm.next < ctx.currentTime + 0.5) {
        const t = bgm.next;
        const s = bgm.step % 16;
        if (s === 0 || s === 8) pluck(s === 0 ? 110 : 146.83, t, 0.09); // 낮은 울림
        if (s % 4 === 0) this.noiseBurst(t, 0.06, 900, 500, 0.025, 1); // 장구 같은 가벼운 박
        if (Math.random() < (s % 2 === 0 ? 0.75 : 0.35)) {
          bgm.note = Math.max(0, Math.min(scale.length - 1, bgm.note + Math.round((Math.random() - 0.5) * 3.2)));
          pluck(scale[bgm.note], t, 0.06);
        }
        bgm.step++;
        bgm.next += beat;
      }
    };
    tick();
    bgm.timer = window.setInterval(tick, 150);
    this.bgm = bgm;
  }

  stopBgm() {
    const ctx = this.ctx;
    if (!ctx || !this.bgm) return;
    const b = this.bgm;
    this.bgm = null;
    clearInterval(b.timer);
    b.gain.gain.cancelScheduledValues(ctx.currentTime);
    b.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4);
    setTimeout(() => b.gain.disconnect(), 2500);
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
