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

  resume(): void {
    if (!this.ctx) this.build();
    void this.ctx?.resume();
  }

  private build(): void {
    const ctx = new AudioContext();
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
    }
  }

  karman(): void {
    if (!this.ctx || !this.musicFilter || this.usingTrack) return;
    this.musicFilter.frequency.setTargetAtTime(2800, this.ctx.currentTime, 0.25);
    this.blip(523, 0.6, "sine", 0.09);
  }

  async useFile(file: File): Promise<void> {
    this.resume();
    if (this.track) {
      this.track.pause();
      URL.revokeObjectURL(this.track.src);
    }
    const audio = new Audio(URL.createObjectURL(file));
    audio.loop = true;
    audio.volume = 0.62;
    this.track = audio;
    this.usingTrack = true;
    if (this.musicGain) this.musicGain.gain.value = 0;
    await audio.play();
  }
}