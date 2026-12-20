import type { SkillId, WeaponId } from '../shared/gameTypes';

export interface AudioSettingsInput {
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  gunSoundsEnabled: boolean;
  gunVolume: number;
  combatSfxEnabled: boolean;
  uiSoundsEnabled: boolean;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private driveBus: WaveShaperNode | null = null;
  private outdoorReverb: ConvolverNode | null = null;
  private drumReverb: ConvolverNode | null = null;
  private cathedralReverb: ConvolverNode | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;
  private brownNoiseBuf: AudioBuffer | null = null;

  private _muted = false;
  private _musicEnabled = true;
  private _musicVolume = 0.55;
  private _gunSoundsEnabled = true;
  private _gunVolume = 0.85;
  private _combatSfxEnabled = true;
  private _uiSoundsEnabled = true;

  // Voice & rate-limit guards to prevent static, clipping, and audio thread dropouts
  private activeVoices = 0;
  private readonly MAX_VOICES = 28;
  private lastLocalShotMs = 0;
  private lastRemoteShotMs = 0;

  // Atmospheric survival music bed state (no radio selector)
  private musicActive = false;
  private musicGain: GainNode | null = null;
  private musicNodes: AudioNode[] = [];
  private listenersBound = false;

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(val: boolean) {
    this._muted = val;
    if (this.masterBus && this.ctx) {
      const t = this.ctx.currentTime;
      this.masterBus.gain.cancelScheduledValues(t);
      this.masterBus.gain.setTargetAtTime(val ? 0.0001 : 0.8, t, 0.02);
    }
    if (val) {
      this.stopMusic();
    } else if (this.musicActive && this._musicEnabled) {
      this.startMusicInternal();
    }
  }

  public applyAudioSettings(opts: AudioSettingsInput): void {
    this._musicEnabled = opts.musicEnabled;
    this._musicVolume = Math.max(0, Math.min(1, opts.musicVolume));
    this._gunSoundsEnabled = opts.gunSoundsEnabled;
    this._gunVolume = Math.max(0, Math.min(1, opts.gunVolume));
    this._combatSfxEnabled = opts.combatSfxEnabled;
    this._uiSoundsEnabled = opts.uiSoundsEnabled;
    this.muted = opts.muted;

    if (this._muted || !this._musicEnabled || this._musicVolume <= 0.01) {
      this.stopMusic();
    } else if (this.musicGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(t);
      this.musicGain.gain.setTargetAtTime(Math.max(0.0001, 0.22 * this._musicVolume), t, 0.06);
    } else if (this.musicActive) {
      this.startMusicInternal();
    }
  }

  private createSoftClipCurve(): Float32Array<ArrayBuffer> {
    const n = 1024;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * 1.9);
    }
    return curve;
  }

  private createNoisePool(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.045 * white) / 1.045;
        data[i] = Math.max(-0.95, Math.min(0.95, last * 2.8));
      } else {
        data[i] = white * 0.9;
      }
    }
    return buf;
  }

  private createImpulseResponse(
    ctx: AudioContext,
    duration: number,
    decay: number,
    lowpassHz: number,
    earlyReflectionsMs: number[]
  ): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = ctx.createBuffer(2, len, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      const alpha = Math.min(0.99, (2 * Math.PI * lowpassHz) / (rate + 2 * Math.PI * lowpassHz));
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const raw = (Math.random() * 2 - 1) * env;
        lp += alpha * (raw - lp);
        data[i] = lp * 0.7;
      }
      for (let r = 0; r < earlyReflectionsMs.length; r++) {
        const idx = Math.floor((earlyReflectionsMs[r] / 1000) * rate) + ch * 11;
        if (idx < len) {
          data[idx] += (0.4 / (r + 1)) * (r % 2 === 0 ? 1 : -1);
        }
      }
    }
    return buf;
  }

  private bindRecoveryListeners(): void {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;
    const tryResume = () => {
      if (!this._muted && this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', tryResume, { passive: true });
    window.addEventListener('keydown', tryResume, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryResume();
    });
  }

  private ensureContext(): AudioContext | null {
    if (this._muted) return null;
    this.bindRecoveryListeners();

    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.ctx = ctx;

        // Master bus -> Brickwall DynamicsCompressor limiter -> destination (eliminates clipping static!)
        const master = ctx.createGain();
        master.gain.value = 0.8;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.knee.value = 8;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.14;

        master.connect(limiter);
        limiter.connect(ctx.destination);
        this.masterBus = master;

        // Single shared soft-clip drive bus (zero per-shot WaveShaper allocations!)
        const drive = ctx.createWaveShaper();
        drive.curve = this.createSoftClipCurve();
        drive.oversample = 'none';
        const driveTrim = ctx.createGain();
        driveTrim.gain.value = 0.82;
        drive.connect(driveTrim);
        driveTrim.connect(master);
        this.driveBus = drive;

        // Pre-allocated shared noise pools (zero per-shot AudioBuffer allocations!)
        this.whiteNoiseBuf = this.createNoisePool(ctx, 3.0, false);
        this.brownNoiseBuf = this.createNoisePool(ctx, 3.5, true);

        // Shared spatial reverbs (all routed safely through master limiter)
        this.outdoorReverb = ctx.createConvolver();
        this.outdoorReverb.buffer = this.createImpulseResponse(
          ctx,
          0.75,
          3.4,
          2400,
          [19, 43, 78, 125]
        );
        const outGain = ctx.createGain();
        outGain.gain.value = 0.28;
        this.outdoorReverb.connect(outGain);
        outGain.connect(master);

        this.drumReverb = ctx.createConvolver();
        this.drumReverb.buffer = this.createImpulseResponse(
          ctx,
          1.15,
          2.9,
          1300,
          [24, 58, 112]
        );
        const drumGain = ctx.createGain();
        drumGain.gain.value = 0.34;
        this.drumReverb.connect(drumGain);
        drumGain.connect(master);

        this.cathedralReverb = ctx.createConvolver();
        this.cathedralReverb.buffer = this.createImpulseResponse(
          ctx,
          2.1,
          2.4,
          3000,
          [35, 76, 134, 210]
        );
        const cathGain = ctx.createGain();
        cathGain.gain.value = 0.44;
        this.cathedralReverb.connect(cathGain);
        cathGain.connect(master);
      }
    }

    if (this.ctx && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private route(
    ctx: AudioContext,
    node: AudioNode,
    cleanupNodes: AudioNode[],
    reverb?: ConvolverNode | null,
    reverbSend = 0.2,
    drive = false
  ): void {
    const dest = drive && this.driveBus ? this.driveBus : this.masterBus ?? ctx.destination;
    node.connect(dest);
    if (reverb && reverbSend > 0) {
      const send = ctx.createGain();
      send.gain.value = reverbSend;
      node.connect(send);
      send.connect(reverb);
      cleanupNodes.push(send);
    }
  }

  private burstNoise(
    ctx: AudioContext,
    t: number,
    dur: number,
    type: BiquadFilterType,
    fStart: number,
    fEnd: number,
    q: number,
    peak: number,
    decayPow: number,
    reverb?: ConvolverNode | null,
    reverbSend = 0.18,
    drive = false,
    colored = false
  ): void {
    if (this.activeVoices >= this.MAX_VOICES) return;
    const pool = colored ? this.brownNoiseBuf : this.whiteNoiseBuf;
    if (!pool) return;

    this.activeVoices += 1;
    const src = ctx.createBufferSource();
    src.buffer = pool;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(25, fStart), t);
    if (fEnd !== fStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(25, fEnd), t + dur);
    }
    filter.Q.setValueAtTime(Math.min(12, q), t);

    const g = ctx.createGain();
    const safePeak = Math.max(0.0002, Math.min(0.65, peak));
    const attack = Math.min(0.004, dur * 0.12);
    // Shape envelope decay steepness cleanly without allocating per-shot buffers
    const midTime = t + dur * Math.max(0.18, Math.min(0.65, 1 / Math.max(1, decayPow * 0.7)));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(safePeak, t + attack);
    if (dur > 0.05 && decayPow > 1.8) {
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, safePeak * 0.24), midTime);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const cleanupNodes: AudioNode[] = [src, filter, g];
    src.connect(filter);
    filter.connect(g);
    this.route(ctx, g, cleanupNodes, reverb, reverbSend, drive);

    const randomOffset = Math.random() * Math.max(0.1, pool.duration - 0.1);
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (const n of cleanupNodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };
    src.start(t, randomOffset);
    src.stop(t + dur + 0.025);
  }

  private toneEnv(
    ctx: AudioContext,
    t: number,
    dur: number,
    wave: OscillatorType,
    fStart: number,
    fEnd: number,
    peak: number,
    attack = 0.004,
    lpHz?: number,
    reverb?: ConvolverNode | null,
    reverbSend = 0.15,
    drive = false
  ): void {
    if (this.activeVoices >= this.MAX_VOICES) return;
    this.activeVoices += 1;

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(Math.max(20, fStart), t);
    if (fEnd !== fStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + dur);
    }

    const g = ctx.createGain();
    const safePeak = Math.max(0.0002, Math.min(0.6, peak));
    const safeAtk = Math.min(attack, dur * 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(safePeak, t + safeAtk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const cleanupNodes: AudioNode[] = [osc, g];
    if (lpHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(lpHz, t);
      osc.connect(f);
      f.connect(g);
      cleanupNodes.push(f);
    } else {
      osc.connect(g);
    }

    this.route(ctx, g, cleanupNodes, reverb, reverbSend, drive);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (const n of cleanupNodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private playShotgunPumpChChk(ctx: AudioContext, t: number, scale = 1): void {
    this.burstNoise(ctx, t, 0.075, 'bandpass', 2400, 1450, 2.5, 0.28 * scale, 1.9, this.outdoorReverb, 0.12);
    this.toneEnv(ctx, t, 0.06, 'triangle', 380, 170, 0.11 * scale, 0.002);

    const s = t + 0.135;
    this.burstNoise(ctx, s, 0.09, 'bandpass', 3100, 1650, 2.8, 0.34 * scale, 2.2, this.outdoorReverb, 0.15);
    this.toneEnv(ctx, s, 0.07, 'triangle', 520, 155, 0.17 * scale, 0.002);
  }

  private playBrassShellDrop(ctx: AudioContext, t: number, scale = 1): void {
    const bounces = [0, 0.09, 0.15];
    bounces.forEach((b, idx) => {
      const s = (1 - idx * 0.32) * scale;
      this.toneEnv(ctx, t + b, 0.055, 'sine', 4150 + idx * 140, 3980, 0.04 * s, 0.001, undefined, this.outdoorReverb, 0.15);
    });
  }

  private playDarkDrumHit(
    ctx: AudioContext,
    t: number,
    fundamental: number,
    intensity = 1
  ): void {
    this.toneEnv(ctx, t, 0.62, 'sine', fundamental * 2.1, fundamental * 0.75, 0.42 * intensity, 0.004, undefined, this.drumReverb, 0.45, true);
    this.toneEnv(ctx, t, 0.34, 'triangle', fundamental * 1.52, fundamental * 1.38, 0.15 * intensity, 0.004, 340, this.drumReverb, 0.4);
    this.burstNoise(ctx, t, 0.055, 'lowpass', 620, 160, 0.9, 0.3 * intensity, 2.2, this.drumReverb, 0.35, true);
  }

  private playAngelVoice(
    ctx: AudioContext,
    t: number,
    dur: number,
    freq: number,
    level: number,
    formants: [number, number, number]
  ): void {
    if (this.activeVoices >= this.MAX_VOICES) return;
    this.activeVoices += 1;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq * 0.998, t);
    osc2.frequency.setValueAtTime(freq * 1.0025, t);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 4.6 + Math.random() * 0.6;
    lfoGain.gain.value = freq * 0.0045;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);

    const voiceBus = ctx.createGain();
    voiceBus.gain.setValueAtTime(0.0001, t);
    voiceBus.gain.linearRampToValueAtTime(level, t + Math.min(0.45, dur * 0.34));
    voiceBus.gain.setValueAtTime(level * 0.92, t + dur * 0.68);
    voiceBus.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const mix = ctx.createGain();
    mix.gain.value = 0.55;
    osc1.connect(mix);
    osc2.connect(mix);

    const cleanupNodes: AudioNode[] = [osc1, osc2, lfo, lfoGain, voiceBus, mix];

    const formantGains = [1.0, 0.55, 0.24];
    const formantQs = [5.5, 7.5, 9.0];
    formants.forEach((fHz, idx) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(fHz, t);
      bp.Q.setValueAtTime(formantQs[idx], t);
      const fg = ctx.createGain();
      fg.gain.value = formantGains[idx];
      mix.connect(bp);
      bp.connect(fg);
      fg.connect(voiceBus);
      cleanupNodes.push(bp, fg);
    });

    const dry = ctx.createGain();
    dry.gain.value = 0.45;
    voiceBus.connect(dry);
    dry.connect(this.masterBus ?? ctx.destination);
    cleanupNodes.push(dry);

    if (this.cathedralReverb) {
      const wet = ctx.createGain();
      wet.gain.value = 0.85;
      voiceBus.connect(wet);
      wet.connect(this.cathedralReverb);
      cleanupNodes.push(wet);
    }

    osc1.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (const n of cleanupNodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };

    lfo.start(t);
    osc1.start(t);
    osc2.start(t);
    lfo.stop(t + dur + 0.05);
    osc1.stop(t + dur + 0.05);
    osc2.stop(t + dur + 0.05);
  }

  // =========================================================================
  // CHOSEN CUE: Game Start — #4 Haunted Radio Feedback
  // =========================================================================
  public playGameStart(): void {
    if (!this._uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const dur = 1.35;
    this.burstNoise(ctx, t, dur, 'bandpass', 2800, 1400, 1.6, 0.1, 0.7, this.outdoorReverb, 0.28);
    this.toneEnv(ctx, t + 0.08, 1.15, 'sine', 1920, 2680, 0.09, 0.25, undefined, this.cathedralReverb, 0.5);
    this.toneEnv(ctx, t + 0.14, 1.05, 'sine', 1965, 2590, 0.065, 0.3, undefined, this.cathedralReverb, 0.5);
    this.toneEnv(ctx, t, 1.2, 'sawtooth', 92, 68, 0.075, 0.15, 260, this.drumReverb, 0.38);
  }

  // =========================================================================
  // CHOSEN CUE: Game Over — #4 Iron Kettle Doom Beat
  // =========================================================================
  public playGameOver(): void {
    if (!this._uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const hits = [
      { at: 0, f: 65.4, i: 0.95 },
      { at: 0.42, f: 58.3, i: 0.75 },
      { at: 0.96, f: 49.0, i: 1.05 },
    ];
    hits.forEach((h) => {
      this.playDarkDrumHit(ctx, t + h.at, h.f, h.i);
      this.toneEnv(ctx, t + h.at, 0.85, 'triangle', h.f * 2.0, h.f * 1.94, 0.13 * h.i, 0.006, 480, this.drumReverb, 0.5);
    });
  }

  // =========================================================================
  // CHOSEN CUE: Reviving Teammates — #1 Soft Angel Choir ("Ahh")
  // =========================================================================
  public playRevive(): void {
    if (!this._uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const ahh: [number, number, number] = [680, 1180, 2750];
    this.playAngelVoice(ctx, t, 1.85, 392.0, 0.085, ahh);
    this.playAngelVoice(ctx, t + 0.06, 1.8, 493.88, 0.075, ahh);
    this.playAngelVoice(ctx, t + 0.12, 1.85, 587.33, 0.07, ahh);
    this.playAngelVoice(ctx, t + 0.18, 1.75, 783.99, 0.045, ahh);
    this.burstNoise(ctx, t, 1.4, 'bandpass', 2600, 1800, 1.8, 0.018, 0.9, this.cathedralReverb, 0.75);
  }

  // =========================================================================
  // CHOSEN CUE: Button Clicking — #1 Heavy Metal Toggle Switch
  // =========================================================================
  public playButtonClick(): void {
    if (!this._uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.burstNoise(ctx, t, 0.026, 'bandpass', 2900, 1200, 2.6, 0.2, 2.9);
    this.toneEnv(ctx, t, 0.024, 'triangle', 580, 210, 0.1, 0.0015);
    this.burstNoise(ctx, t + 0.016, 0.022, 'highpass', 3600, 2400, 2.0, 0.12, 3.0);
  }

  // =========================================================================
  // CHOSEN CUE: Getting Hit by a Zombie — #2 Heavy Blunt Impact & Crunch
  // =========================================================================
  public playHurt(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.toneEnv(ctx, t, 0.18, 'sine', 125, 34, 0.34, 0.002, undefined, this.drumReverb, 0.22, true);
    this.burstNoise(ctx, t, 0.075, 'bandpass', 1600, 460, 1.9, 0.28, 2.5, this.outdoorReverb, 0.14, true);
    this.burstNoise(ctx, t + 0.04, 0.08, 'bandpass', 2200, 680, 2.3, 0.22, 2.7);
  }

  // =========================================================================
  // CHOSEN CUE: Realistic Gun Shooting (All 7 Weapons Individually)
  // =========================================================================
  public playShot(weaponId: WeaponId, volumeScale = 1): void {
    if (!this._gunSoundsEnabled || this._gunVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const nowMs = performance.now();
    const isLocal = volumeScale >= 0.65;
    if (isLocal) {
      if (nowMs - this.lastLocalShotMs < 36) return;
      this.lastLocalShotMs = nowMs;
    } else {
      // Rate-limit remote/bot/turret gunshots so squad firefights stay crisp & static-free
      if (nowMs - this.lastRemoteShotMs < 55 || this.activeVoices > 18) return;
      this.lastRemoteShotMs = nowMs;
    }

    const t = ctx.currentTime + 0.004;
    const v = Math.min(1, Math.max(0.15, volumeScale)) * 0.66 * this._gunVolume;

    const fire = (opts: {
      crackFreq: number;
      crackGain: number;
      bodyFreqStart: number;
      bodyFreqEnd: number;
      bodyDur: number;
      bodyGain: number;
      blastDur: number;
      blastLpStart: number;
      blastLpEnd: number;
      blastGain: number;
      reverbSend: number;
      mechDelay?: number;
    }) => {
      this.burstNoise(
        ctx,
        t,
        0.028,
        'bandpass',
        opts.crackFreq,
        opts.crackFreq * 0.45,
        0.85,
        opts.crackGain * v,
        2.8,
        isLocal ? this.outdoorReverb : null,
        opts.reverbSend * 0.6,
        true
      );
      this.burstNoise(
        ctx,
        t + 0.003,
        opts.blastDur,
        'lowpass',
        opts.blastLpStart,
        opts.blastLpEnd,
        0.8,
        opts.blastGain * v,
        1.85,
        isLocal ? this.outdoorReverb : null,
        opts.reverbSend * 0.8,
        true,
        true
      );
      this.toneEnv(
        ctx,
        t,
        opts.bodyDur,
        'sine',
        opts.bodyFreqStart,
        opts.bodyFreqEnd,
        opts.bodyGain * v,
        0.0015,
        undefined,
        null,
        0,
        true
      );
      if (isLocal && opts.mechDelay) {
        this.burstNoise(ctx, t + opts.mechDelay, 0.024, 'bandpass', 3300, 1900, 2.6, 0.1 * v, 2.8);
      }
    };

    switch (weaponId) {
      case 'shotgun':
        fire({
          crackFreq: 1850,
          crackGain: 0.4,
          bodyFreqStart: 125,
          bodyFreqEnd: 28,
          bodyDur: 0.22,
          bodyGain: 0.44,
          blastDur: 0.28,
          blastLpStart: 1350,
          blastLpEnd: 160,
          blastGain: 0.44,
          reverbSend: 0.45,
        });
        if (isLocal) {
          this.playShotgunPumpChChk(ctx, t + 0.28, v);
        }
        break;

      case 'pistol':
        fire({
          crackFreq: 2450,
          crackGain: 0.38,
          bodyFreqStart: 175,
          bodyFreqEnd: 46,
          bodyDur: 0.12,
          bodyGain: 0.32,
          blastDur: 0.17,
          blastLpStart: 2100,
          blastLpEnd: 280,
          blastGain: 0.36,
          reverbSend: 0.38,
        });
        break;

      case 'smg':
        fire({
          crackFreq: 2100,
          crackGain: 0.28,
          bodyFreqStart: 195,
          bodyFreqEnd: 58,
          bodyDur: 0.075,
          bodyGain: 0.24,
          blastDur: 0.1,
          blastLpStart: 1750,
          blastLpEnd: 320,
          blastGain: 0.28,
          reverbSend: 0.25,
          mechDelay: 0.032,
        });
        break;

      case 'rifle':
        fire({
          crackFreq: 2750,
          crackGain: 0.4,
          bodyFreqStart: 155,
          bodyFreqEnd: 38,
          bodyDur: 0.14,
          bodyGain: 0.35,
          blastDur: 0.2,
          blastLpStart: 2400,
          blastLpEnd: 240,
          blastGain: 0.36,
          reverbSend: 0.42,
          mechDelay: 0.04,
        });
        break;

      case 'sniper':
        fire({
          crackFreq: 3150,
          crackGain: 0.46,
          bodyFreqStart: 148,
          bodyFreqEnd: 29,
          bodyDur: 0.24,
          bodyGain: 0.42,
          blastDur: 0.34,
          blastLpStart: 2900,
          blastLpEnd: 170,
          blastGain: 0.42,
          reverbSend: 0.6,
        });
        if (isLocal) {
          this.burstNoise(ctx, t + 0.18, 0.26, 'bandpass', 980, 320, 1.2, 0.11 * v, 1.9, this.outdoorReverb, 0.5);
        }
        break;

      case 'lmg':
        fire({
          crackFreq: 1950,
          crackGain: 0.33,
          bodyFreqStart: 138,
          bodyFreqEnd: 36,
          bodyDur: 0.11,
          bodyGain: 0.33,
          blastDur: 0.15,
          blastLpStart: 1550,
          blastLpEnd: 220,
          blastGain: 0.34,
          reverbSend: 0.34,
          mechDelay: 0.036,
        });
        break;

      case 'raygun':
        this.toneEnv(ctx, t, 0.22, 'sawtooth', 1420, 190, 0.22 * v, 0.002, 2600, this.outdoorReverb, 0.38, true);
        this.toneEnv(ctx, t, 0.16, 'sine', 680, 95, 0.32 * v, 0.002, undefined, this.outdoorReverb, 0.3, true);
        this.burstNoise(ctx, t, 0.06, 'bandpass', 3600, 1400, 2.2, 0.22 * v, 2.4, this.outdoorReverb, 0.25);
        break;
    }
  }

  // =========================================================================
  // Realistic Per-Weapon Reloading (Shotgun ch-chk + tailored weapon reloads)
  // =========================================================================
  public playReload(weaponId: WeaponId): void {
    if (!this._gunSoundsEnabled || this._gunVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;

    switch (weaponId) {
      case 'shotgun':
        this.burstNoise(ctx, t, 0.055, 'bandpass', 2100, 1200, 2.0, 0.18, 2.4);
        this.toneEnv(ctx, t + 0.015, 0.045, 'sine', 340, 210, 0.12, 0.002);
        this.burstNoise(ctx, t + 0.24, 0.055, 'bandpass', 2250, 1300, 2.0, 0.18, 2.4);
        this.toneEnv(ctx, t + 0.255, 0.045, 'sine', 360, 225, 0.12, 0.002);
        this.playShotgunPumpChChk(ctx, t + 0.5, 0.9);
        break;

      case 'pistol':
        this.burstNoise(ctx, t, 0.035, 'bandpass', 2800, 1600, 2.6, 0.16, 2.8);
        this.toneEnv(ctx, t + 0.14, 0.06, 'sine', 210, 95, 0.18, 0.002);
        for (let i = 0; i < 4; i++) {
          const s = t + 0.27 + i * 0.055;
          this.burstNoise(ctx, s, 0.018, 'bandpass', 3400 + i * 110, 2400, 3.6, 0.12, 3.0);
        }
        this.toneEnv(ctx, t + 0.55, 0.075, 'triangle', 420, 125, 0.2, 0.002, undefined, this.outdoorReverb, 0.16);
        break;

      case 'smg':
        this.burstNoise(ctx, t, 0.045, 'bandpass', 2200, 1200, 2.2, 0.16, 2.5);
        this.toneEnv(ctx, t + 0.2, 0.07, 'sine', 180, 68, 0.22, 0.002);
        this.burstNoise(ctx, t + 0.39, 0.075, 'bandpass', 2600, 1500, 2.6, 0.22, 2.3, this.outdoorReverb, 0.14);
        this.toneEnv(ctx, t + 0.44, 0.05, 'triangle', 480, 210, 0.14, 0.002);
        break;

      case 'rifle':
        this.burstNoise(ctx, t, 0.04, 'bandpass', 2600, 1400, 2.6, 0.18, 2.6);
        this.toneEnv(ctx, t + 0.19, 0.065, 'triangle', 320, 110, 0.2, 0.002);
        this.burstNoise(ctx, t + 0.38, 0.07, 'bandpass', 3000, 1900, 2.8, 0.22, 2.2);
        this.burstNoise(ctx, t + 0.49, 0.085, 'bandpass', 3400, 1550, 2.6, 0.26, 2.4, this.outdoorReverb, 0.16);
        break;

      case 'sniper':
        this.burstNoise(ctx, t, 0.035, 'bandpass', 3200, 2100, 3.0, 0.16, 2.8);
        this.burstNoise(ctx, t + 0.09, 0.075, 'bandpass', 2600, 1600, 2.4, 0.2, 2.0);
        this.playBrassShellDrop(ctx, t + 0.22, 0.85);
        this.burstNoise(ctx, t + 0.27, 0.075, 'bandpass', 2800, 1500, 2.5, 0.22, 2.2);
        this.toneEnv(ctx, t + 0.37, 0.055, 'triangle', 490, 185, 0.16, 0.002, undefined, this.outdoorReverb, 0.14);
        break;

      case 'lmg':
        this.burstNoise(ctx, t, 0.05, 'bandpass', 2400, 1200, 2.2, 0.18, 2.4);
        this.toneEnv(ctx, t + 0.16, 0.045, 'sine', 3400, 2900, 0.05, 0.001);
        this.toneEnv(ctx, t + 0.38, 0.11, 'sine', 160, 52, 0.26, 0.002, undefined, this.outdoorReverb, 0.2);
        this.burstNoise(ctx, t + 0.56, 0.09, 'bandpass', 2600, 1400, 2.4, 0.24, 2.2);
        break;

      case 'raygun':
        this.burstNoise(ctx, t, 0.07, 'bandpass', 2400, 900, 2.2, 0.16, 2.2);
        this.toneEnv(ctx, t + 0.08, 0.45, 'sawtooth', 520, 140, 0.1, 0.02, 1200, this.outdoorReverb, 0.22);
        this.toneEnv(ctx, t + 0.55, 2.7, 'sine', 160, 1180, 0.11, 0.35, 2200, this.cathedralReverb, 0.3);
        this.toneEnv(ctx, t + 3.25, 0.22, 'sine', 1240, 1560, 0.15, 0.01, undefined, this.outdoorReverb, 0.26);
        break;
    }
  }

  public playDryClick(): void {
    if (!this._gunSoundsEnabled || this._gunVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    this.burstNoise(ctx, t, 0.022, 'bandpass', 3400, 1600, 3.0, 0.18 * this._gunVolume, 3.0);
    this.toneEnv(ctx, t, 0.025, 'triangle', 760, 320, 0.08 * this._gunVolume, 0.001);
  }

  public playGunBreak(): void {
    if (!this._gunSoundsEnabled || this._gunVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.toneEnv(ctx, t, 0.24, 'sawtooth', 340, 75, 0.16 * this._gunVolume, 0.004, 900, this.outdoorReverb, 0.22);
    this.burstNoise(ctx, t, 0.14, 'bandpass', 1800, 520, 1.8, 0.22 * this._gunVolume, 2.2, this.outdoorReverb, 0.18);
  }

  public playPickup(kind: 'ammo' | 'repair' | 'health' | 'armor' | 'weapon'): void {
    if (!this._uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.005;
    if (kind === 'ammo') {
      this.burstNoise(ctx, now, 0.045, 'bandpass', 2200, 1200, 2.2, 0.15, 2.5);
      this.toneEnv(ctx, now + 0.04, 0.06, 'triangle', 580, 420, 0.09, 0.002);
      return;
    }
    if (kind === 'repair') {
      this.burstNoise(ctx, now, 0.05, 'bandpass', 2800, 1600, 2.6, 0.16, 2.4);
      this.toneEnv(ctx, now + 0.06, 0.08, 'triangle', 620, 460, 0.11, 0.002);
      return;
    }
    if (kind === 'weapon') {
      this.burstNoise(ctx, now, 0.055, 'bandpass', 2400, 1300, 2.4, 0.18, 2.4);
      this.toneEnv(ctx, now + 0.06, 0.07, 'triangle', 460, 220, 0.14, 0.002);
      return;
    }
    const freqs = kind === 'health' ? [440, 554.37, 659.25] : [392, 523.25, 659.25];
    freqs.forEach((f, idx) => {
      this.toneEnv(ctx, now + idx * 0.055, 0.16, 'triangle', f, f, 0.085, 0.006, 1800, this.cathedralReverb, 0.22);
    });
  }

  public playBossSiren(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this.toneEnv(ctx, t, 0.95, 'sawtooth', 110, 82, 0.2, 0.12, 420, this.drumReverb, 0.45);
  }

  public playBossSlam(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.playDarkDrumHit(ctx, t, 42, 1.05);
  }

  public playRayBlast(): void {
    if (!this._gunSoundsEnabled || this._gunVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    const g = this._gunVolume;
    this.toneEnv(ctx, t, 0.28, 'sine', 180, 42, 0.34 * g, 0.002, undefined, this.drumReverb, 0.35, true);
    this.toneEnv(ctx, t, 0.24, 'sawtooth', 840, 150, 0.16 * g, 0.003, 1900, this.outdoorReverb, 0.4, true);
    this.burstNoise(ctx, t, 0.18, 'bandpass', 2200, 480, 1.5, 0.28 * g, 2.0, this.outdoorReverb, 0.35, true);
  }

  public playSkillCast(skillId: SkillId): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.006;
    if (skillId === 'turret') {
      this.toneEnv(ctx, t, 0.12, 'sine', 145, 58, 0.28, 0.002, undefined, this.outdoorReverb, 0.22, true);
      this.burstNoise(ctx, t, 0.08, 'bandpass', 1800, 750, 2.0, 0.25, 2.4);
      this.toneEnv(ctx, t + 0.13, 0.22, 'sawtooth', 320, 780, 0.1, 0.02, 1600, this.outdoorReverb, 0.18);
    } else if (skillId === 'heal_circle') {
      [440, 554.37, 659.25, 880].forEach((f, idx) => {
        this.toneEnv(ctx, t + idx * 0.05, 0.45, 'triangle', f, f * 1.01, 0.1, 0.02, 2200, this.cathedralReverb, 0.4);
      });
    } else if (skillId === 'speed_circle') {
      this.burstNoise(ctx, t, 0.35, 'bandpass', 600, 3200, 1.6, 0.2, 1.2, this.outdoorReverb, 0.3);
      this.toneEnv(ctx, t, 0.32, 'sine', 340, 1120, 0.15, 0.02, undefined, this.outdoorReverb, 0.25);
    } else {
      this.playDarkDrumHit(ctx, t, 78, 0.68);
      this.toneEnv(ctx, t + 0.04, 0.38, 'sawtooth', 220, 440, 0.13, 0.02, 1300, this.drumReverb, 0.35, true);
    }
  }

  public playSupplyDropIncoming(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this.burstNoise(ctx, t, 0.14, 'bandpass', 2200, 900, 1.8, 0.22, 1.8, this.outdoorReverb, 0.35);
    this.toneEnv(ctx, t + 0.05, 0.95, 'sine', 1380, 620, 0.11, 0.08, undefined, this.outdoorReverb, 0.42);
    this.toneEnv(ctx, t + 0.1, 1.1, 'triangle', 140, 88, 0.13, 0.15, 380, this.drumReverb, 0.38);
  }

  public playSupplyDropLanded(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.playDarkDrumHit(ctx, t, 48, 1.0);
    this.burstNoise(ctx, t, 0.16, 'bandpass', 1400, 380, 1.5, 0.28, 2.0, this.outdoorReverb, 0.3, true);
    this.burstNoise(ctx, t + 0.12, 0.08, 'highpass', 2600, 1800, 2.2, 0.18, 2.5);
  }

  public playTrainHorn(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const chord = [233.08, 293.66, 369.99];
    const blasts = [
      { offset: 0, dur: 0.9 },
      { offset: 1.12, dur: 1.1 },
    ];
    for (const b of blasts) {
      for (const freq of chord) {
        this.toneEnv(
          ctx,
          t + b.offset,
          b.dur,
          'sawtooth',
          freq * 0.992,
          freq,
          0.075,
          0.09,
          960,
          this.outdoorReverb,
          0.45,
          true
        );
      }
      this.burstNoise(
        ctx,
        t + b.offset,
        b.dur * 0.88,
        'bandpass',
        1100,
        750,
        1.4,
        0.06,
        1.0,
        this.outdoorReverb,
        0.25
      );
    }
  }

  public playTrainRumble(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this.burstNoise(ctx, t, 4.4, 'lowpass', 200, 130, 0.9, 0.24, 0.65, this.drumReverb, 0.22, false, true);
    this.toneEnv(ctx, t, 4.2, 'sawtooth', 54, 46, 0.08, 0.35, 155, this.drumReverb, 0.22);
    for (let i = 0; i < 8; i++) {
      const hitT = t + 0.24 + i * 0.46;
      const envScale = i < 2 ? 0.55 : i > 5 ? 0.5 : 0.8;
      this.burstNoise(ctx, hitT, 0.06, 'bandpass', 720, 280, 1.8, 0.13 * envScale, 2.2);
    }
  }

  public playBarrelExplosion(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    this.playDarkDrumHit(ctx, t, 38, 1.15);
    this.toneEnv(ctx, t, 0.5, 'sine', 135, 28, 0.42, 0.002, undefined, this.drumReverb, 0.45, true);
    this.burstNoise(ctx, t, 0.42, 'lowpass', 1850, 190, 0.9, 0.42, 1.35, this.outdoorReverb, 0.42, true, true);
    this.burstNoise(ctx, t + 0.06, 0.68, 'bandpass', 760, 210, 1.1, 0.28, 1.1, this.drumReverb, 0.38, false, true);
  }

  public playBranchGrab(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    this.burstNoise(ctx, t, 0.07, 'bandpass', 1750, 720, 2.4, 0.22, 2.2, this.outdoorReverb, 0.22);
    this.toneEnv(ctx, t + 0.02, 0.26, 'sawtooth', 165, 92, 0.12, 0.015, 520, this.outdoorReverb, 0.28);
    this.burstNoise(ctx, t + 0.09, 0.055, 'bandpass', 2500, 1150, 2.8, 0.18, 2.5);
    this.burstNoise(ctx, t + 0.17, 0.09, 'bandpass', 1300, 480, 2.0, 0.16, 1.9, this.outdoorReverb, 0.18);
  }

  public playMudStuck(): void {
    if (!this._combatSfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    this.burstNoise(ctx, t, 0.19, 'bandpass', 620, 190, 2.6, 0.28, 1.5, this.outdoorReverb, 0.18);
    this.toneEnv(ctx, t, 0.22, 'sine', 140, 56, 0.24, 0.01, undefined, this.drumReverb, 0.22);
    this.burstNoise(ctx, t + 0.12, 0.15, 'bandpass', 480, 150, 3.0, 0.2, 1.6);
  }

  public playWaveSkip(): void {
    if (!this._uiSoundsEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.burstNoise(ctx, t, 0.24, 'bandpass', 700, 2800, 1.8, 0.18, 1.3, this.outdoorReverb, 0.28);
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this.toneEnv(ctx, t + idx * 0.055, 0.28, 'triangle', freq, freq * 1.005, 0.11, 0.008, 2600, this.cathedralReverb, 0.3);
    });
  }

  // =========================================================================
  // Atmospheric Survival Background Music (Controlled by Music Toggle & Volume)
  // =========================================================================
  public stopMusic(): void {
    const oldGain = this.musicGain;
    const oldNodes = this.musicNodes;
    this.musicGain = null;
    this.musicNodes = [];

    if (oldGain && this.ctx) {
      const t = this.ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(t);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), t);
        oldGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      } catch {
        // ignore
      }
      setTimeout(() => {
        for (const node of oldNodes) {
          try {
            if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
              (node as AudioScheduledSourceNode).stop();
            }
            node.disconnect();
          } catch {
            // ignore
          }
        }
        try {
          oldGain.disconnect();
        } catch {
          // ignore
        }
      }, 340);
    }
  }

  private startMusicInternal(): void {
    if (this._muted || !this._musicEnabled || this._musicVolume <= 0.01) {
      this.stopMusic();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.musicGain) return;

    const t = ctx.currentTime + 0.02;
    const master = ctx.createGain();
    const targetVol = Math.max(0.0001, 0.22 * this._musicVolume);
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(targetVol, t + 0.8);
    master.connect(this.masterBus ?? ctx.destination);
    this.musicGain = master;

    const nodes: AudioNode[] = [];
    const register = <T extends AudioNode>(n: T): T => {
      nodes.push(n);
      return n;
    };

    // Moody low survival drone triad (D1, A1, F2) with gentle slow breath LFO
    const lp = register(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 240;

    const swellGain = register(ctx.createGain());
    swellGain.gain.value = 0.44;

    const lfo = register(ctx.createOscillator());
    lfo.type = 'sine';
    lfo.frequency.value = 0.12;
    const lfoGain = register(ctx.createGain());
    lfoGain.gain.value = 0.14;
    lfo.connect(lfoGain);
    lfoGain.connect(swellGain.gain);

    const freqs = [55, 82.41, 110.2];
    freqs.forEach((f, idx) => {
      const osc = register(ctx.createOscillator());
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const og = register(ctx.createGain());
      og.gain.value = idx === 0 ? 0.52 : idx === 1 ? 0.28 : 0.16;
      osc.connect(og);
      og.connect(lp);
      osc.start(t);
    });

    lp.connect(swellGain);
    swellGain.connect(master);
    lfo.start(t);

    this.musicNodes = nodes;
  }

  public setMusicActive(active: boolean): void {
    this.musicActive = active;
    if (!active || this._muted || !this._musicEnabled || this._musicVolume <= 0.01) {
      this.stopMusic();
      return;
    }
    this.startMusicInternal();
  }
}

export const soundEngine = new SoundEngine();
