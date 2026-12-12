export class ArcadeAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftNoiseGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;

  private enabled = false;
  private userMuted = false;
  private initialized = false;

  // Sequencer state (128 BPM 16th-note retro-pop groove)
  private nextStepTime = 0;
  private currentStep = 0;
  private readonly stepDuration = 60 / 128 / 4; // ~0.117s

  // Upbeat Y2K Coastal Retro-Pop chord progression: Fmaj7 -> G6 -> Em7 -> Am7
  private readonly bassNotes = [
    43.65, 43.65, 87.31, 43.65, 43.65, 87.31, 43.65, 87.31, // F1/F2
    49.00, 49.00, 98.00, 49.00, 49.00, 98.00, 49.00, 98.00, // G1/G2
    41.20, 41.20, 82.41, 41.20, 41.20, 82.41, 41.20, 82.41, // E1/E2
    55.00, 55.00, 110.0, 55.00, 55.00, 110.0, 49.00, 98.00, // A1/A2 -> G
  ];

  // Bright catchy retro-pop arpeggio & melody lead (MIDI-like Hz)
  private readonly leadNotes = [
    523.25, 0, 659.25, 783.99, 0, 659.25, 880.0, 0,
    587.33, 0, 659.25, 783.99, 0, 987.77, 783.99, 0,
    659.25, 0, 783.99, 987.77, 0, 783.99, 659.25, 0,
    880.0, 0, 783.99, 659.25, 523.25, 0, 587.33, 659.25,
  ];

  private readonly arpChords = [
    [349.23, 440.0, 523.25, 659.25], // Fmaj7
    [392.0, 493.88, 587.33, 659.25], // G6
    [329.63, 392.0, 493.88, 587.33], // Em7
    [440.0, 523.25, 659.25, 783.99], // Am7
  ];

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlockOnGesture(): boolean {
    if (this.userMuted || this.enabled) return this.enabled;
    return this.setEnabled(true, false);
  }

  public setEnabled(next: boolean, explicitUserAction = true): boolean {
    if (explicitUserAction) {
      this.userMuted = !next;
    }
    this.enabled = next;
    if (next && !this.initialized) {
      this.init();
    }
    if (this.ctx && this.ctx.state === 'suspended' && next) {
      void this.ctx.resume();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(next ? 0.28 : 0, this.ctx.currentTime, 0.05);
    }
    if (next && this.ctx) {
      this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.05);
    }
    return this.enabled;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled, true);
  }

  private init(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.enabled ? 0.28 : 0;
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    // Music bus + retro delay echo
    const musicGain = ctx.createGain();
    musicGain.gain.value = 0.56;
    musicGain.connect(masterGain);
    this.musicGain = musicGain;

    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = this.stepDuration * 3; // Dotted-eighth retro echo
    const delayFb = ctx.createGain();
    delayFb.gain.value = 0.28;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.24;
    delay.connect(delayFb);
    delayFb.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(musicGain);
    this.delayNode = delay;

    // SFX bus
    const sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.65;
    sfxGain.connect(masterGain);
    this.sfxGain = sfxGain;

    // Shared white noise buffer
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noiseBuffer;

    // Engine dual sawtooth + triangle synth
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 390;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.14;
    engineFilter.connect(engineGain);
    engineGain.connect(sfxGain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 58;
    osc1.connect(engineFilter);
    osc1.start();

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 116;
    osc2.connect(engineFilter);
    osc2.start();

    this.engineOsc = osc1;
    this.engineSubOsc = osc2;
    this.engineGain = engineGain;

    // Drift tire/spark sizzle noise
    const driftSrc = ctx.createBufferSource();
    driftSrc.buffer = noiseBuffer;
    driftSrc.loop = true;

    const driftFilter = ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.value = 1350;
    driftFilter.Q.value = 3.5;

    const driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    driftSrc.connect(driftFilter);
    driftFilter.connect(driftGain);
    driftGain.connect(sfxGain);
    driftSrc.start();
    this.driftNoiseGain = driftGain;

    // Nitro boost whoosh
    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = noiseBuffer;
    nitroSrc.loop = true;

    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'highpass';
    nitroFilter.frequency.value = 720;

    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(sfxGain);
    nitroSrc.start();
    this.nitroGain = nitroGain;

    this.nextStepTime = ctx.currentTime + 0.05;
    this.initialized = true;
  }

  private scheduleMusicStep(step: number, time: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const stepIn32 = step % 32;
    const chordIdx = Math.floor(stepIn32 / 8);

    // 1. Four-on-the-floor Kick on steps 0, 4, 8, 12...
    if (step % 4 === 0) {
      const kickOsc = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(145, time);
      kickOsc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
      kickGain.gain.setValueAtTime(0.45, time);
      kickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
      kickOsc.connect(kickGain);
      kickGain.connect(this.musicGain);
      kickOsc.start(time);
      kickOsc.stop(time + 0.15);
    }

    // 2. Retro Snare on 4 & 12 (backbeat)
    if (step % 8 === 4 && this.noiseBuffer) {
      const snrNoise = ctx.createBufferSource();
      snrNoise.buffer = this.noiseBuffer;
      const snrFilter = ctx.createBiquadFilter();
      snrFilter.type = 'bandpass';
      snrFilter.frequency.value = 1800;
      const snrGain = ctx.createGain();
      snrGain.gain.setValueAtTime(0.26, time);
      snrGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      snrNoise.connect(snrFilter);
      snrFilter.connect(snrGain);
      snrGain.connect(this.musicGain);
      snrNoise.start(time);
      snrNoise.stop(time + 0.14);
    }

    // 3. Crisp Off-beat Hi-Hat
    if (step % 2 === 1 && this.noiseBuffer) {
      const hat = ctx.createBufferSource();
      hat.buffer = this.noiseBuffer;
      const hatFilter = ctx.createBiquadFilter();
      hatFilter.type = 'highpass';
      hatFilter.frequency.value = 6800;
      const hatGain = ctx.createGain();
      hatGain.gain.setValueAtTime(step % 4 === 2 ? 0.12 : 0.065, time);
      hatGain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      hat.connect(hatFilter);
      hatFilter.connect(hatGain);
      hatGain.connect(this.musicGain);
      hat.start(time);
      hat.stop(time + 0.05);
    }

    // 4. Driving Synthwave Bassline
    const bassFreq = this.bassNotes[stepIn32];
    if (bassFreq > 0) {
      const bOsc = ctx.createOscillator();
      bOsc.type = 'sawtooth';
      bOsc.frequency.setValueAtTime(bassFreq, time);

      const bFilter = ctx.createBiquadFilter();
      bFilter.type = 'lowpass';
      bFilter.frequency.setValueAtTime(680, time);
      bFilter.frequency.exponentialRampToValueAtTime(190, time + this.stepDuration * 0.9);

      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.24, time);
      bGain.gain.exponentialRampToValueAtTime(0.001, time + this.stepDuration * 0.92);

      bOsc.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(this.musicGain);
      bOsc.start(time);
      bOsc.stop(time + this.stepDuration);
    }

    // 5. Shimmering Y2K Arp Pluck every 2 steps
    if (step % 2 === 0) {
      const chord = this.arpChords[chordIdx];
      const arpFreq = chord[(step / 2) % chord.length];
      const arpOsc = ctx.createOscillator();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(arpFreq, time);

      const arpGain = ctx.createGain();
      arpGain.gain.setValueAtTime(0.11, time);
      arpGain.gain.exponentialRampToValueAtTime(0.001, time + this.stepDuration * 1.6);

      arpOsc.connect(arpGain);
      arpGain.connect(this.musicGain);
      if (this.delayNode) arpGain.connect(this.delayNode);
      arpOsc.start(time);
      arpOsc.stop(time + this.stepDuration * 1.7);
    }

    // 6. Catchy Retro-Pop Synth Lead Melody
    const leadFreq = this.leadNotes[stepIn32];
    if (leadFreq > 0) {
      const lOsc1 = ctx.createOscillator();
      const lOsc2 = ctx.createOscillator();
      lOsc1.type = 'square';
      lOsc2.type = 'sawtooth';
      lOsc1.frequency.setValueAtTime(leadFreq, time);
      lOsc2.frequency.setValueAtTime(leadFreq * 1.005, time); // Y2K chorus detune

      const lFilter = ctx.createBiquadFilter();
      lFilter.type = 'lowpass';
      lFilter.frequency.setValueAtTime(2400, time);

      const lGain = ctx.createGain();
      lGain.gain.setValueAtTime(0.09, time);
      lGain.gain.exponentialRampToValueAtTime(0.001, time + this.stepDuration * 1.9);

      lOsc1.connect(lFilter);
      lOsc2.connect(lFilter);
      lFilter.connect(lGain);
      lGain.connect(this.musicGain);
      if (this.delayNode) lGain.connect(this.delayNode);

      lOsc1.start(time);
      lOsc2.start(time);
      lOsc1.stop(time + this.stepDuration * 2);
      lOsc2.stop(time + this.stepDuration * 2);
    }
  }

  public playCoinPickup(combo = 0): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pitchBoost = 1 + Math.min(8, combo) * 0.035;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(987.77 * pitchBoost, now); // B5
    osc.frequency.setValueAtTime(1318.51 * pitchBoost, now + 0.065); // E6

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  public update(speedKmh: number, isDrifting: boolean, driftIntensity: number, isBoosting: boolean): void {
    if (!this.initialized || !this.ctx || !this.enabled) return;

    const now = this.ctx.currentTime;

    // Advance lookahead sequencer for tight retro-pop BGM rhythm
    while (this.nextStepTime < now + 0.14) {
      this.scheduleMusicStep(this.currentStep, this.nextStepTime);
      this.nextStepTime += this.stepDuration;
      this.currentStep++;
    }

    const speedNorm = Math.min(1, speedKmh / 280);
    const baseFreq = 50 + speedNorm * 130 + (isBoosting ? 24 : 0);

    if (this.engineOsc && this.engineSubOsc && this.engineGain) {
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
      this.engineGain.gain.setTargetAtTime(0.11 + speedNorm * 0.14, now, 0.06);
    }

    if (this.driftNoiseGain) {
      const targetDrift = isDrifting ? Math.min(0.22, driftIntensity * 0.24) : 0;
      this.driftNoiseGain.gain.setTargetAtTime(targetDrift, now, 0.05);
    }

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(isBoosting ? 0.24 : 0, now, 0.05);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
