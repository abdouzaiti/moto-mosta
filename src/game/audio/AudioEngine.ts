import type { AudioSettings, CameraMode, MotorcycleSpec, WeatherType } from '../../config/types';
import { clamp } from '../../utils/math';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';

/**
 * 100% procedural Web Audio API motorcycle & Mediterranean acoustic engine.
 * Synthesizes RPM-mapped exhaust harmonics per engine type (Inline-4, V-Twin,
 * Triple, Parallel-Twin), throttle load resonance, gearshift pops, tire hum/scrub,
 * velocity-mapped wind rush, and sea/rain ambience.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;

  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private exhaustResonator: BiquadFilterNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private seaGain: GainNode | null = null;

  private started = false;
  private lastGear = 1;
  private settings: AudioSettings = {
    masterVolume: 0.72,
    engineVolume: 0.8,
    windVolume: 0.55,
    ambienceVolume: 0.5,
    muted: false,
  };

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
      master.connect(ctx.destination);
      this.masterGain = master;

      // --- 1. Motorcycle Engine & Exhaust Synthesis Chain ---
      const engGain = ctx.createGain();
      engGain.gain.value = 0.001;
      engGain.connect(master);
      this.engineGain = engGain;

      const resonator = ctx.createBiquadFilter();
      resonator.type = 'peaking';
      resonator.frequency.value = 210;
      resonator.Q.value = 2.4;
      resonator.gain.value = 6.5;
      resonator.connect(engGain);
      this.exhaustResonator = resonator;

      const exhaustFilter = ctx.createBiquadFilter();
      exhaustFilter.type = 'lowpass';
      exhaustFilter.frequency.value = 240;
      exhaustFilter.Q.value = 1.6;
      exhaustFilter.connect(resonator);
      this.exhaustFilter = exhaustFilter;

      // Subtle exhaust waveshaper for warm mechanical grit
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 256 - 1;
        curve[i] = Math.tanh(x * 2.2);
      }
      shaper.curve = curve;
      shaper.connect(exhaustFilter);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;
      const g1 = ctx.createGain();
      g1.gain.value = 0.42;
      osc1.connect(g1).connect(shaper);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 110;
      const g2 = ctx.createGain();
      g2.gain.value = 0.34;
      osc2.connect(g2).connect(shaper);

      const oscSub = ctx.createOscillator();
      oscSub.type = 'sawtooth';
      oscSub.frequency.value = 27.5;
      const gSub = ctx.createGain();
      gSub.gain.value = 0.28;
      oscSub.connect(gSub).connect(shaper);

      osc1.start();
      osc2.start();
      oscSub.start();

      this.oscPrimary = osc1;
      this.oscHarmonic = osc2;
      this.oscSub = oscSub;

      // --- Shared Pink/White Noise Buffer for Wind, Tires, Sea & Rain ---
      const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = clamp((b0 + b1 + b2 + white * 0.14) * 0.75, -1, 1);
      }

      const makeNoiseSource = () => {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        src.start();
        return src;
      };

      // --- 2. Speed-Dependent Wind Rush ---
      const windSrc = makeNoiseSource();
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.85;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.001;
      windSrc.connect(windFilter).connect(windGain).connect(master);
      this.windFilter = windFilter;
      this.windGain = windGain;

      // --- 3. Tire Road Hum & Cornering Scrub ---
      const tireSrc = makeNoiseSource();
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 620;
      tireFilter.Q.value = 1.4;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0.001;
      tireSrc.connect(tireFilter).connect(tireGain).connect(master);
      this.tireFilter = tireFilter;
      this.tireGain = tireGain;

      // --- 4. Mediterranean Coastal Breeze / Sea & Rain Ambience ---
      const ambGain = ctx.createGain();
      ambGain.gain.value = this.settings.ambienceVolume * 0.25;
      ambGain.connect(master);
      this.ambienceGain = ambGain;

      const seaSrc = makeNoiseSource();
      const seaFilter = ctx.createBiquadFilter();
      seaFilter.type = 'lowpass';
      seaFilter.frequency.value = 260;
      const seaGain = ctx.createGain();
      seaGain.gain.value = 0.35;
      seaSrc.connect(seaFilter).connect(seaGain).connect(ambGain);
      this.seaGain = seaGain;

      const rainSrc = makeNoiseSource();
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1100;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.001;
      rainSrc.connect(rainFilter).connect(rainGain).connect(ambGain);
      this.rainFilter = rainFilter;
      this.rainGain = rainGain;

      this.started = true;
    } catch {
      // Ignore browser audio restrictions until next user gesture
    }
  }

  public updateSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const targetMaster = settings.muted ? 0 : settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(targetMaster, t, 0.05);
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(settings.ambienceVolume * 0.28, t, 0.08);
    }
  }

  public triggerGearPop(): void {
    if (!this.ctx || !this.engineGain || this.settings.muted) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
      g.gain.setValueAtTime(0.28 * this.settings.engineVolume, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.12);
    } catch {
      // Ignore
    }
  }

  public update(
    state: MotorcyclePhysicsState,
    spec: MotorcycleSpec,
    weather: WeatherType,
    cameraMode: CameraMode,
    isPaused: boolean,
  ): void {
    if (!this.started || !this.ctx) return;

    const t = this.ctx.currentTime;
    if (isPaused) {
      this.engineGain?.gain.setTargetAtTime(0.001, t, 0.08);
      this.windGain?.gain.setTargetAtTime(0.001, t, 0.08);
      this.tireGain?.gain.setTargetAtTime(0.001, t, 0.08);
      return;
    }

    // Trigger subtle exhaust pop on gear change
    if (state.gear !== this.lastGear) {
      this.lastGear = state.gear;
      if (state.speedMs > 5) {
        this.triggerGearPop();
      }
    }

    // Engine character multipliers per cylinder layout (with ShiftCam on M 1000 RR and Sugomi growl on Z1000)
    const isM1000RR = spec.id === 'bmw_m1000rr';
    const isZ1000 = spec.id === 'kawasaki_z1000';
    const firingMult =
      spec.engineType === 'inline4'
        ? isM1000RR
          ? 0.0345
          : isZ1000
            ? 0.0315
            : 0.032
        : spec.engineType === 'triple'
          ? 0.025
          : spec.engineType === 'vtwin'
            ? 0.0175
            : 0.021;

    const harmonicRatio =
      spec.engineType === 'inline4'
        ? isM1000RR && state.rpm > 9500
          ? 2.25
          : isZ1000 && state.rpm > 6500
            ? 2.12
            : 2.0
        : spec.engineType === 'triple'
          ? 1.5
          : spec.engineType === 'vtwin'
            ? 1.33
            : 1.75;

    const baseFreq = clamp(state.rpm * firingMult, 24, 580);
    const rpmNorm = clamp(state.rpm / spec.maxRpm, 0, 1);

    this.oscPrimary?.frequency.setTargetAtTime(baseFreq, t, 0.035);
    this.oscHarmonic?.frequency.setTargetAtTime(baseFreq * harmonicRatio, t, 0.035);
    this.oscSub?.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.035);

    // Exhaust muffler opens up under throttle + ShiftCam top-end / Sugomi intake growl + tunnel resonance boost
    const tunnelBoost = state.isInTunnel ? 1.45 : 1.0;
    const topEndOpen = isM1000RR && state.rpm > 9500 ? 450 : isZ1000 && state.rpm > 6000 ? 320 : 0;
    const cutoff = (180 + rpmNorm * 1450 + state.throttleApplied * 950 + topEndOpen) * tunnelBoost;
    this.exhaustFilter?.frequency.setTargetAtTime(clamp(cutoff, 140, 4200), t, 0.04);
    this.exhaustResonator?.frequency.setTargetAtTime(
      140 + rpmNorm * (isM1000RR ? 420 : isZ1000 ? 380 : 340),
      t,
      0.06,
    );

    const engVol =
      (0.11 + state.throttleApplied * 0.17 + rpmNorm * 0.14) *
      this.settings.engineVolume *
      (state.isInTunnel ? 1.25 : 1.0);
    this.engineGain?.gain.setTargetAtTime(engVol, t, 0.05);

    // Wind rush increases quadratically with speed & slightly more present in 1st-person helmet view
    const speedKmh = state.speedMs * 3.6;
    const windFrac = clamp((speedKmh - 20) / 210, 0, 1);
    const fpWindBoost = cameraMode === 'first_person' ? 1.25 : 0.9;
    this.windFilter?.frequency.setTargetAtTime(220 + windFrac * 1350, t, 0.06);
    this.windGain?.gain.setTargetAtTime(
      windFrac * windFrac * 0.34 * this.settings.windVolume * fpWindBoost,
      t,
      0.08,
    );

    // Tire road hum + cornering/wet scrub
    const roadHum = clamp(speedKmh / 140, 0, 1) * (state.isOnRoad ? 0.045 : 0.11);
    const slipBoost = state.tireSlip * 0.14;
    this.tireFilter?.frequency.setTargetAtTime(
      state.isOnRoad ? 520 + state.tireSlip * 720 : 280 + windFrac * 220,
      t,
      0.06,
    );
    this.tireGain?.gain.setTargetAtTime(
      (roadHum + slipBoost) * this.settings.engineVolume,
      t,
      0.06,
    );

    // Mediterranean sea waves & rain pattering ambience
    const rainTarget = weather === 'rain' && !state.isInTunnel ? 0.55 : 0.001;
    this.rainGain?.gain.setTargetAtTime(rainTarget, t, 0.25);
    this.rainFilter?.frequency.setTargetAtTime(state.isInTunnel ? 400 : 1200, t, 0.2);

    const seaLfo = 0.28 + Math.sin(t * 0.35) * 0.12;
    this.seaGain?.gain.setTargetAtTime(state.isInTunnel ? 0.05 : seaLfo, t, 0.3);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.started = false;
    }
  }
}
