const MENU_VOLUME = 0.3;
const BED_VOLUME = 0.3;
const TITLE_SRCS = [
  "/audio/title.ogg",
  "/audio/title.mp3",
  "/audio/once-upon-a-time.mp3",
  "/audio/respite.mp3",
] as const;
const SHOP_SRC = "/audio/shop.mp3";
const SNOWDIN_SRC = "/audio/snowdin.mp3";
const ONCE_SRC = "/audio/once-upon-a-time.mp3";

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private track: HTMLAudioElement | null = null;
  usingTrack = false;
  private lastThrottle = 0;
  private maxQPlayed = false;

  private bed: HTMLAudioElement | null = null;
  private shop: HTMLAudioElement | null = null;
  private snowdin: HTMLAudioElement | null = null;
  private onceUpon: HTMLAudioElement | null = null;
  private bedEnabled = false;
  private shopWanted = false;
  private custom = false;
  private titleStarted = false;
  private unlock: (() => void) | null = null;
  private visHandler: (() => void) | null = null;

  resume(): void {
    try {
      if (!this.ctx) this.build();
      void this.ctx?.resume().catch(() => {});
    } catch {
      /* Safari blocks AudioContext until a gesture; armUnlock retries. */
    }
  }

  private build(): void {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.82;
    master.connect(ctx.destination);
    this.master = master;

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = last * 0.92 + (Math.random() * 2 - 1) * 0.08;
      data[i] = last * 2.2 + (Math.random() * 2 - 1) * 0.25;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 160;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    noise.start();
    this.engineFilter = filter;
    this.engineGain = gain;

    const padNoise = ctx.createBufferSource();
    padNoise.buffer = buffer;
    padNoise.loop = true;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "bandpass";
    padFilter.frequency.value = 280;
    const padGain = ctx.createGain();
    padGain.gain.value = 0;
    padNoise.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(master);
    padNoise.start();
    this.padGain = padGain;

    const music = ctx.createGain();
    music.gain.value = 0;
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = "lowpass";
    musicFilter.frequency.value = 480;
    musicFilter.connect(music);
    music.connect(master);
    this.musicGain = music;
    this.musicFilter = musicFilter;
    const notes = [73.42, 146.83, 220.0, 277.18, 369.99];
    for (const freq of notes) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 8;
      const g = ctx.createGain();
      g.gain.value = freq < 100 ? 0.09 : 0.045;
      osc.connect(g);
      g.connect(musicFilter);
      osc.start();
    }
  }

  private blip(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.12): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  ignition(): void {
    this.blip(90, 0.35, "sawtooth", 0.08);
    this.blip(48, 0.5, "square", 0.05);
  }

  cutoff(): void {
    this.blip(220, 0.18, "triangle", 0.06);
  }

  stageClunk(): void {
    this.blip(62, 0.12, "square", 0.14);
    window.setTimeout(() => this.blip(48, 0.08, "square", 0.1), 40);
  }

  aeroWhoosh(): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.4;
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
  }

  update(throttle: number, alt: number, audible: boolean, onPad: boolean, qDyn: number): void {
    if (!this.ctx || !this.engineGain || !this.engineFilter || !this.musicGain || !this.musicFilter || !this.padGain) return;
    const now = this.ctx.currentTime;
    const thin = Math.min(1, Math.max(alt, 0) / 120_000);
    this.engineGain.gain.setTargetAtTime(audible ? throttle * (0.52 - thin * 0.18) : 0, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(90 + throttle * 620 + thin * 900, now, 0.07);
    this.padGain.gain.setTargetAtTime(audible && onPad && throttle < 0.02 ? 0.08 : 0, now, 0.2);

    if (throttle > 0.12 && this.lastThrottle <= 0.05) this.ignition();
    if (throttle < 0.04 && this.lastThrottle > 0.1) this.cutoff();
    this.lastThrottle = throttle;

    if (!this.maxQPlayed && qDyn > 9000 && alt > 8000) {
      this.maxQPlayed = true;
      this.aeroWhoosh();
    }
    if (alt < 3000) this.maxQPlayed = false;

    if (!this.usingTrack) {
      const open = 360 + thin * 1800;
      this.musicFilter.frequency.setTargetAtTime(open, now, 0.5);
      this.musicGain.gain.setTargetAtTime(audible ? 0.18 : 0, now, 0.4);
    } else if (this.bedEnabled && this.bed && !this.shopWanted && !this.custom) {
      this.bed.volume = audible ? 0.12 : BED_VOLUME;
    }
  }

  karman(): void {
    if (!this.ctx || !this.musicFilter || this.usingTrack) return;
    this.musicFilter.frequency.setTargetAtTime(2800, this.ctx.currentTime, 0.25);
    this.blip(523, 0.6, "sine", 0.09);
  }

  async useFile(file: File): Promise<void> {
    this.custom = true;
    this.shopWanted = false;
    this.bedEnabled = false;
    this.pauseReset(this.shop);
    this.pauseKeep(this.bed);
    this.pauseKeep(this.snowdin);
    this.pauseKeep(this.onceUpon);
    this.releaseTrack();
    this.resume();
    const audio = new Audio(URL.createObjectURL(file));
    audio.loop = true;
    audio.volume = 0.62;
    this.track = audio;
    this.usingTrack = true;
    if (this.musicGain) this.musicGain.gain.value = 0;
    await audio.play();
  }

  /** Title/load bed: `/audio/title.ogg` then `.mp3`, then local Undertale tracks. Silent if missing. */
  startTitleLoop(): void {
    if (this.titleStarted || this.custom) return;
    this.titleStarted = true;
    this.bedEnabled = true;
    this.watchVisibility();
    this.armUnlock();
    void this.ensureBed().then(() => this.applyMixer());
  }

  setBedEnabled(on: boolean): void {
    if (this.custom) return;
    this.bedEnabled = on;
    this.applyMixer();
  }

  /** Menu open: stop every non-shop bed, then loop Shop. */
  playShopMenu(): void {
    if (this.custom) return;
    this.shopWanted = true;
    this.armUnlock();
    void this.ensureShop().then(() => this.applyMixer());
    this.applyMixer();
  }

  /** Menu close: stop Shop (pause + reset). Resume Respite if that bed is still enabled. */
  stopShopMenu(): void {
    if (this.custom) return;
    this.shopWanted = false;
    this.applyMixer();
  }

  private applyMixer(): void {
    if (this.custom) return;

    this.pauseKeep(this.snowdin);
    this.pauseKeep(this.onceUpon);

    if (this.shopWanted) {
      this.pauseKeep(this.bed);
      if (this.shop) {
        this.shop.volume = MENU_VOLUME;
        void this.playEl(this.shop);
        this.usingTrack = true;
        if (this.musicGain) this.musicGain.gain.value = 0;
      }
      return;
    }

    this.pauseReset(this.shop);
    if (this.bedEnabled && this.bed) {
      this.bed.volume = BED_VOLUME;
      void this.playEl(this.bed);
      this.usingTrack = true;
      if (this.musicGain) this.musicGain.gain.value = 0;
      return;
    }

    this.pauseKeep(this.bed);
    this.usingTrack = false;
  }

  private async ensureBed(): Promise<void> {
    if (this.bed) return;
    for (const url of TITLE_SRCS) {
      const el = await this.loadSrc(url, BED_VOLUME);
      if (el) {
        this.bed = el;
        return;
      }
    }
  }

  private async ensureShop(): Promise<void> {
    if (this.shop) return;
    this.shop = await this.loadSrc(SHOP_SRC, MENU_VOLUME);
  }

  private async ensureAlts(): Promise<void> {
    if (!this.snowdin) this.snowdin = await this.loadSrc(SNOWDIN_SRC, BED_VOLUME);
    if (!this.onceUpon) this.onceUpon = await this.loadSrc(ONCE_SRC, BED_VOLUME);
    this.pauseKeep(this.snowdin);
    this.pauseKeep(this.onceUpon);
  }

  private loadSrc(url: string, volume: number): Promise<HTMLAudioElement | null> {
    return new Promise((resolve) => {
      const audio = new Audio();
      audio.preload = "auto";
      audio.loop = true;
      audio.volume = volume;
      audio.setAttribute("playsinline", "");
      audio.setAttribute("webkit-playsinline", "");
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        audio.removeEventListener("canplaythrough", onOk);
        audio.removeEventListener("canplay", onOk);
        audio.removeEventListener("error", onErr);
        window.clearTimeout(timer);
        resolve(ok ? audio : null);
      };
      const onOk = () => finish(true);
      const onErr = () => finish(false);
      const timer = window.setTimeout(() => finish(audio.readyState >= 2), 8000);
      audio.addEventListener("canplaythrough", onOk);
      audio.addEventListener("canplay", onOk);
      audio.addEventListener("error", onErr);
      audio.src = url;
    });
  }

  private async playEl(el: HTMLAudioElement | null): Promise<void> {
    if (!el || document.hidden) return;
    this.resume();
    try {
      await el.play();
      this.disarmUnlock();
    } catch {
      this.armUnlock();
    }
  }

  private pauseKeep(el: HTMLAudioElement | null): void {
    if (!el) return;
    el.pause();
  }

  private pauseReset(el: HTMLAudioElement | null): void {
    if (!el) return;
    el.pause();
    el.currentTime = 0;
  }

  private armUnlock(): void {
    if (this.unlock) return;
    const unlock = () => {
      this.resume();
      this.applyMixer();
    };
    this.unlock = unlock;
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    window.addEventListener("touchstart", unlock, true);
  }

  private disarmUnlock(): void {
    if (!this.unlock) return;
    window.removeEventListener("pointerdown", this.unlock, true);
    window.removeEventListener("keydown", this.unlock, true);
    window.removeEventListener("touchstart", this.unlock, true);
    this.unlock = null;
  }

  private watchVisibility(): void {
    if (this.visHandler) return;
    this.visHandler = () => {
      if (document.hidden) {
        this.pauseKeep(this.bed);
        this.pauseKeep(this.shop);
        this.pauseKeep(this.track);
        return;
      }
      this.applyMixer();
      if (this.custom && this.track) void this.track.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", this.visHandler);
  }

  private releaseTrack(): void {
    if (!this.track) return;
    const src = this.track.src;
    this.track.pause();
    this.track.removeAttribute("src");
    this.track.load();
    if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    this.track = null;
  }
}
