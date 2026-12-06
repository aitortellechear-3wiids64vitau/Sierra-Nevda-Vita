import type { GroundSurfaceType } from '../types/vita';

// Sintetizador Web Audio espacial para viento alpino, muffle interior, generador diésel y pisadas por superficie
export class MountainAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private generatorOsc: OscillatorNode | null = null;
  private generatorGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    if (!this.ctx) {
      this.init();
    }
    this.enabled = !this.enabled;
    if (this.ctx && this.masterGain) {
      if (this.enabled && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? 0.58 : 0.0,
        this.ctx.currentTime,
        0.15
      );
    }
    return this.enabled;
  }

  private init(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Buffer de ruido rosa/marrón de 3 segundos
    const length = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    this.noiseBuffer = buffer;

    // Viento continuo con filtro dinámico (se amortigua al entrar en cabañas)
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 260;
    this.windFilter.Q.value = 1.6;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.24;

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();

    // Zumbido grave de generador diésel en el pueblo habitado
    const genFilter = this.ctx.createBiquadFilter();
    genFilter.type = 'lowpass';
    genFilter.frequency.value = 185;

    this.generatorOsc = this.ctx.createOscillator();
    this.generatorOsc.type = 'sawtooth';
    this.generatorOsc.frequency.value = 54;

    this.generatorGain = this.ctx.createGain();
    this.generatorGain.gain.value = 0.0;

    this.generatorOsc.connect(genFilter);
    genFilter.connect(this.generatorGain);
    this.generatorGain.connect(this.masterGain);
    this.generatorOsc.start();
  }

  public updateAtmosphere(
    timeSec: number,
    elevation: number,
    indoors: boolean,
    distToGenerator: number
  ): void {
    if (!this.ctx || !this.windFilter || !this.windGain || !this.enabled) return;
    const gust = Math.sin(timeSec * 0.35) * 0.5 + Math.sin(timeSec * 0.91) * 0.3;
    const elevFactor = Math.min(1.5, Math.max(0.75, 0.8 + elevation * 0.035));
    const indoorMuffle = indoors ? 0.32 : 1.0;

    this.windFilter.frequency.setTargetAtTime(
      (indoors ? 130 : 220) + (gust + 0.8) * 145 * elevFactor * indoorMuffle,
      this.ctx.currentTime,
      0.25
    );
    this.windGain.gain.setTargetAtTime(
      (0.15 + (gust + 0.8) * 0.11) * indoorMuffle,
      this.ctx.currentTime,
      0.25
    );

    if (this.generatorGain) {
      const genVol = Math.max(0, 1 - distToGenerator / 34);
      this.generatorGain.gain.setTargetAtTime(genVol * genVol * 0.18, this.ctx.currentTime, 0.2);
    }
  }

  public playFootstep(surface: GroundSurfaceType): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;

    if (surface === 'wood') {
      // Crujido seco de tablones de madera interiores
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135 + Math.random() * 45, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
      return;
    }

    // Crujido de nieve profunda / camino helado
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'road' ? 1250 + Math.random() * 350 : 820 + Math.random() * 280;
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 0.2);
  }

  public playFlashlightClick(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1600, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playClueChime(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    [392, 587.33].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.linearRampToValueAtTime(0.13, now + idx * 0.09 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.65);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.7);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
