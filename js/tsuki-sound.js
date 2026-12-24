// Zero-asset cozy Web Audio API synthesizer for TsukiLand.
// AudioContext is constructed lazily ONLY inside unlock() after an explicit gesture.
(() => {
  'use strict';

  const MUTE_KEY = 'home.tsuki.muted';
  const VALID_MOODS = { morning: true, golden: true, dusk: true };
  const AMBIENT_TARGET_GAIN = 0.021;

  let muted = readMuted();
  let currentMood = 'morning';
  let isHidden = false;

  let ctx = null;
  let master = null;
  let sfxBus = null;
  let ambMaster = null;
  let amb = null;

  let whiteNoiseBuf = null;
  let pinkNoiseBuf = null;

  let lastPipTime = -1;
  let lastStepTime = -1;
  let lastSniffTime = -1;
  let lastScratchTime = -1;
  let lastPopTime = -1;
  let pawFlip = 1;
  let ambActive = false;
  let ambBuildTimer = null;
  let cricketTimer = null;
  let suspendTimer = null;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function readMuted() {
    try {
      return window.localStorage.getItem(MUTE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function writeMuted(value) {
    try {
      window.localStorage.setItem(MUTE_KEY, value ? '1' : '0');
    } catch (_) {}
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rampParam(param, target, now, duration) {
    if (!param) return;
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now);
      } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
      }
      param.linearRampToValueAtTime(target, now + Math.max(0.005, duration));
    } catch (_) {
      try { param.value = target; } catch (__) {}
    }
  }

  function getWhiteNoiseBuf(audioCtx) {
    if (whiteNoiseBuf) return whiteNoiseBuf;
    const sr = audioCtx.sampleRate || 44100;
    const len = Math.max(1, Math.round(sr * 0.45));
    const white = audioCtx.createBuffer(1, len, sr);
    const wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wd[i] = Math.random() * 2 - 1;
    }
    whiteNoiseBuf = white;
    return whiteNoiseBuf;
  }

  function getPinkNoiseBuf(audioCtx) {
    if (pinkNoiseBuf) return pinkNoiseBuf;
    const sr = audioCtx.sampleRate || 44100;
    const len = Math.max(1, Math.round(sr * 0.5));
    // Soft pink-ish noise with seamless loop crossfade for hillside breeze.
    const pink = audioCtx.createBuffer(1, len, sr);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    const fade = Math.min(1024, len >> 3);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      pd[len - fade + i] = pd[len - fade + i] * (1 - k) + pd[i] * k;
    }
    pinkNoiseBuf = pink;
    return pinkNoiseBuf;
  }

  function buildAmbientBed(audioCtx, dest) {
    // Layer 1: Gentle looping hillside breeze through a softly breathing bandpass filter.
    const breezeSrc = audioCtx.createBufferSource();
    breezeSrc.buffer = getPinkNoiseBuf(audioCtx);
    breezeSrc.loop = true;

    const breezeFilter = audioCtx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 520;
    breezeFilter.Q.value = 0.85;

    const breezeGain = audioCtx.createGain();
    breezeGain.gain.value = 0.85;

    const lfo = audioCtx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    const lfoDepth = audioCtx.createGain();
    lfoDepth.gain.value = 110;
    lfo.connect(lfoDepth);
    lfoDepth.connect(breezeFilter.frequency);

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(dest);

    // Layer 2: Ultra-soft sunlit/golden harmonic shimmer (open fifth, gentle breath).
    const padFilter = audioCtx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 920;
    padFilter.Q.value = 0.5;

    const padGain = audioCtx.createGain();
    padGain.gain.value = 0.06;

    const oscA = audioCtx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 293.66; // D4

    const oscB = audioCtx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 440.0; // A4

    const oscC = audioCtx.createOscillator();
    oscC.type = 'triangle';
    oscC.frequency.value = 587.33; // D5 (very quiet warmth)
    const oscCGain = audioCtx.createGain();
    oscCGain.gain.value = 0.18;

    const shimmerLfo = audioCtx.createOscillator();
    shimmerLfo.type = 'sine';
    shimmerLfo.frequency.value = 0.17;
    const shimmerLfoGain = audioCtx.createGain();
    shimmerLfoGain.gain.value = 1.6;
    shimmerLfo.connect(shimmerLfoGain);
    shimmerLfoGain.connect(oscB.frequency);

    oscA.connect(padFilter);
    oscB.connect(padFilter);
    oscC.connect(oscCGain);
    oscCGain.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(dest);

    const now = audioCtx.currentTime;
    breezeSrc.start(now);
    lfo.start(now);
    oscA.start(now);
    oscB.start(now);
    oscC.start(now);
    shimmerLfo.start(now);

    return {
      breezeFilter,
      breezeGain,
      lfoDepth,
      padFilter,
      padGain,
      oscA,
      oscB,
      oscC,
    };
  }

  function stopCrickets() {
    if (cricketTimer !== null) {
      clearTimeout(cricketTimer);
      cricketTimer = null;
    }
  }

  function playCricketShimmer() {
    if (!ctx || !ambMaster || muted || isHidden || currentMood !== 'dusk') return;
    if (ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const baseFreq = 4150 + Math.random() * 420;
      const pulses = 2 + (Math.random() < 0.45 ? 1 : 0);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = baseFreq;
      bp.Q.value = 8;
      bp.connect(ambMaster);

      for (let i = 0; i < pulses; i++) {
        const t = now + i * 0.068;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, t);
        osc.frequency.linearRampToValueAtTime(baseFreq * 1.015, t + 0.042);

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.26, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);

        osc.connect(g);
        g.connect(bp);
        osc.start(t);
        osc.stop(t + 0.06);
      }
    } catch (_) {}
  }

  function scheduleCrickets() {
    if (!ctx || muted || isHidden || currentMood !== 'dusk') {
      stopCrickets();
      return;
    }
    if (cricketTimer !== null) return;
    const delay = 1900 + Math.random() * 2900;
    cricketTimer = setTimeout(() => {
      cricketTimer = null;
      if (!ctx || muted || isHidden || currentMood !== 'dusk') return;
      playCricketShimmer();
      scheduleCrickets();
    }, delay);
  }

  function applyMoodToAmbience(mood, duration) {
    if (!ctx || !amb) return;
    const now = ctx.currentTime;
    const dur = duration == null ? 0.9 : duration;

    if (mood === 'golden') {
      rampParam(amb.breezeFilter.frequency, 360, now, dur);
      rampParam(amb.breezeFilter.Q, 0.72, now, dur);
      rampParam(amb.breezeGain.gain, 0.62, now, dur);
      rampParam(amb.lfoDepth.gain, 80, now, dur);
      rampParam(amb.padFilter.frequency, 1150, now, dur);
      rampParam(amb.padGain.gain, 0.24, now, dur);
      rampParam(amb.oscA.frequency, 293.66, now, dur); // D4
      rampParam(amb.oscB.frequency, 440.0, now, dur);  // A4
      rampParam(amb.oscC.frequency, 554.37, now, dur); // C#5 warm maj7 glow
      stopCrickets();
    } else if (mood === 'dusk') {
      rampParam(amb.breezeFilter.frequency, 250, now, dur);
      rampParam(amb.breezeFilter.Q, 0.65, now, dur);
      rampParam(amb.breezeGain.gain, 0.52, now, dur);
      rampParam(amb.lfoDepth.gain, 55, now, dur);
      rampParam(amb.padFilter.frequency, 680, now, dur);
      rampParam(amb.padGain.gain, 0.14, now, dur);
      rampParam(amb.oscA.frequency, 220.0, now, dur);  // A3
      rampParam(amb.oscB.frequency, 329.63, now, dur); // E4
      rampParam(amb.oscC.frequency, 493.88, now, dur); // B4 twilight add9
      if (!muted && !isHidden) scheduleCrickets();
    } else {
      // morning: airy warm sunlit breeze
      rampParam(amb.breezeFilter.frequency, 540, now, dur);
      rampParam(amb.breezeFilter.Q, 0.85, now, dur);
      rampParam(amb.breezeGain.gain, 0.86, now, dur);
      rampParam(amb.lfoDepth.gain, 120, now, dur);
      rampParam(amb.padFilter.frequency, 900, now, dur);
      rampParam(amb.padGain.gain, 0.07, now, dur);
      rampParam(amb.oscA.frequency, 261.63, now, dur); // C4
      rampParam(amb.oscB.frequency, 392.0, now, dur);  // G4
      rampParam(amb.oscC.frequency, 523.25, now, dur); // C5
      stopCrickets();
    }
  }

  function clearPendingSuspend() {
    if (suspendTimer !== null) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
  }

  function clearPendingAmbientBuild() {
    if (ambBuildTimer !== null) {
      clearTimeout(ambBuildTimer);
      ambBuildTimer = null;
    }
  }

  function scheduleAmbientBuild() {
    if (!ctx || !ambMaster || amb || ambBuildTimer !== null || muted || isHidden) return;
    ambBuildTimer = setTimeout(() => {
      ambBuildTimer = null;
      if (!ctx || ctx.state === 'closed' || !ambMaster || amb || muted || isHidden) return;
      try {
        amb = buildAmbientBed(ctx, ambMaster);
        applyMoodToAmbience(currentMood, 0.08);
        const now = ctx.currentTime;
        rampParam(ambMaster.gain, AMBIENT_TARGET_GAIN, now, 1.1);
        ambActive = true;
      } catch (_) {
        amb = null;
      }
    }, 60);
  }

  function ensureContext() {
    if (ctx && ctx.state === 'closed') {
      stopCrickets();
      clearPendingAmbientBuild();
      ctx = null;
      master = null;
      sfxBus = null;
      ambMaster = null;
      amb = null;
      whiteNoiseBuf = null;
      pinkNoiseBuf = null;
      ambActive = false;
    }
    if (ctx) return true;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();
      lastPipTime = -1;
      lastStepTime = -1;
      lastSniffTime = -1;
      lastScratchTime = -1;
      lastPopTime = -1;
      whiteNoiseBuf = null;
      pinkNoiseBuf = null;
      ambActive = false;

      master = ctx.createGain();
      master.gain.value = (muted || isHidden) ? 0 : 1;

      // Gentle master soft limiter so overlapping cozy sounds never clip.
      let outputNode = ctx.destination;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.14;
        comp.connect(ctx.destination);
        outputNode = comp;
      }
      master.connect(outputNode);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.92;
      sfxBus.connect(master);

      ambMaster = ctx.createGain();
      ambMaster.gain.value = 0.0001;
      ambMaster.connect(master);

      // Defer ambient noise/oscillator graph off the synchronous click hot path.
      scheduleAmbientBuild();
      return true;
    } catch (_) {
      clearPendingAmbientBuild();
      ctx = null;
      master = null;
      sfxBus = null;
      ambMaster = null;
      amb = null;
      whiteNoiseBuf = null;
      pinkNoiseBuf = null;
      return false;
    }
  }

  // ---------- Low-level cozy synth helpers ----------

  function playTone(opts) {
    const now = opts.time != null ? opts.time : ctx.currentTime;
    const attack = opts.attack != null ? opts.attack : 0.008;
    const dur = Math.max(opts.duration || 0.25, attack + 0.01);
    const gainPeak = Math.max(0.0002, opts.gain || 0.1);

    const osc = ctx.createOscillator();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, opts.freq), now);
    if (opts.freqEnd && opts.freqEnd !== opts.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), now + (opts.freqTime || dur));
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    let tail = g;
    if (opts.filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = opts.filterType || 'lowpass';
      f.frequency.setValueAtTime(opts.filterFreq, now);
      if (opts.filterEnd) {
        f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterEnd), now + dur);
      }
      if (opts.filterQ) f.Q.value = opts.filterQ;
      osc.connect(g);
      g.connect(f);
      tail = f;
    } else {
      osc.connect(g);
    }

    tail.connect(opts.dest || sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.025);
  }

  function playMarimba(freq, time, gain, dur) {
    const t = time != null ? time : ctx.currentTime;
    const d = dur || 0.36;
    const g = gain != null ? gain : 0.11;
    playTone({ type: 'sine', freq, time: t, attack: 0.005, duration: d, gain: g });
    playTone({ type: 'triangle', freq: freq * 2.0, time: t, attack: 0.004, duration: d * 0.42, gain: g * 0.28, filterFreq: 3200 });
    playTone({ type: 'sine', freq: freq * 3.98, time: t, attack: 0.003, duration: d * 0.14, gain: g * 0.08 });
  }

  function playNoiseBurst(opts) {
    const buf = opts.pink ? getPinkNoiseBuf(ctx) : getWhiteNoiseBuf(ctx);
    if (!buf) return;
    const now = opts.time != null ? opts.time : ctx.currentTime;
    const atk = opts.attack != null ? opts.attack : 0.004;
    const dur = Math.max(opts.duration || 0.06, atk + 0.01);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(60, opts.freq || 1500), now);
    if (opts.freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.freqEnd), now + dur);
    }
    filter.Q.value = opts.Q != null ? opts.Q : 1.5;

    const g = ctx.createGain();
    const peak = Math.max(0.0002, opts.gain || 0.06);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(opts.dest || sfxBus);

    const maxOffset = Math.max(0, src.buffer.duration - dur - 0.05);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
    src.start(now, offset, dur + 0.02);
  }

  function synthBark(distant = false) {
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = distant ? .20 : .55;
    out.connect(sfxBus);

    // Chesty French bulldog "wuf": falling sawtooth buzz through closing mouth filter + 80ms breathy onset.
    const pitch = distant ? 1.38 : 0.92 + Math.random() * 0.16;
    const mouth = ctx.createBiquadFilter();
    mouth.type = 'lowpass';
    mouth.Q.value = 6;
    mouth.frequency.setValueAtTime(distant ? 980 : 1900, now);
    mouth.frequency.exponentialRampToValueAtTime(420, now + 0.17);
    mouth.connect(out);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(330 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(520 * pitch, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(150 * pitch, now + 0.19);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    osc.connect(gain);
    gain.connect(mouth);
    osc.start(now);
    osc.stop(now + 0.23);

    const noise = ctx.createBufferSource();
    const sampleCount = Math.max(1, Math.round(ctx.sampleRate * 0.08));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    noise.buffer = buffer;
    const breath = ctx.createGain();
    breath.gain.value = 0.08;
    noise.connect(breath);
    breath.connect(mouth);
    noise.start(now);
  }

  function playConfirmChime() {
    if (!ctx || !sfxBus || muted || isHidden) return;
    try {
      const now = ctx.currentTime;
      playMarimba(659.25, now, 0.09, 0.22);        // E5
      playMarimba(880.0, now + 0.065, 0.095, 0.3); // A5
    } catch (_) {}
  }

  // ---------- Exhibit synthesizers ----------

  function playOwnthread(step) {
    const now = ctx.currentTime;
    // Rhythmic sewing-machine stitch ticks (5 rapid crisp clicks).
    for (let i = 0; i < 5; i++) {
      const t = now + i * 0.046;
      playNoiseBurst({ time: t, duration: 0.018, freq: 2400 + (i % 2) * 350, Q: 3.2, gain: 0.065 });
      playTone({ type: 'triangle', freq: 520 + (i % 2) * 60, freqEnd: 240, time: t, attack: 0.002, duration: 0.024, gain: 0.05 });
    }
    // Crisp fabric snip (metallic shear snick).
    const snipT = now + 0.25;
    playNoiseBurst({ time: snipT, duration: 0.048, filterType: 'highpass', freq: 3400, freqEnd: 6200, Q: 1.4, gain: 0.085 });
    playTone({ type: 'sine', freq: 3150, freqEnd: 2650, time: snipT, attack: 0.002, duration: 0.06, gain: 0.045 });
    playTone({ type: 'sine', freq: 4720, time: snipT + 0.006, attack: 0.002, duration: 0.05, gain: 0.03 });
    // Bright tailoring chime (subtle colorway interval shift by step).
    const roots = [587.33, 659.25, 783.99]; // D5, E5, G5
    const root = roots[step % roots.length];
    playMarimba(root, now + 0.33, 0.1, 0.36);
    playMarimba(root * 1.25, now + 0.41, 0.11, 0.44);
  }

  function playLanternReader(step) {
    const now = ctx.currentTime;
    // Crisp brass slider toggle click.
    playNoiseBurst({ time: now, duration: 0.022, freq: 2900, freqEnd: 1600, Q: 2.8, gain: 0.075 });
    playTone({ type: 'triangle', freq: 1180, freqEnd: 520, time: now, attack: 0.002, duration: 0.032, gain: 0.07 });
    playTone({ type: 'sine', freq: 2350, time: now + 0.018, attack: 0.002, duration: 0.045, gain: 0.04 });

    // Resonant warm lantern bell tone varying cleanly across stepIndex 0/1/2.
    const pitches = [523.25, 659.25, 783.99]; // C5, E5, G5
    const f = pitches[step % pitches.length];
    const bellT = now + 0.055;
    playTone({ type: 'sine', freq: f, time: bellT, attack: 0.008, duration: 0.62, gain: 0.12 });
    playTone({ type: 'sine', freq: f * 2.0, time: bellT, attack: 0.008, duration: 0.42, gain: 0.045 });
    playTone({ type: 'sine', freq: f * 3.01, time: bellT + 0.005, attack: 0.006, duration: 0.24, gain: 0.018 });
  }

  function playLanternPodcasts(step) {
    const now = ctx.currentTime;
    // Lively 5-note ascending warm brass horn briefing riff (3 thematic keys).
    const riffs = [
      [261.63, 329.63, 392.0, 440.0, 523.25], // C major morning briefing
      [293.66, 369.99, 440.0, 493.88, 587.33], // D major tech roundup
      [349.23, 440.0, 523.25, 587.33, 698.46], // F major neighborhood news
    ];
    const notes = riffs[step % riffs.length];
    const offsets = [0, 0.11, 0.22, 0.34, 0.46];

    for (let i = 0; i < notes.length; i++) {
      const t = now + offsets[i];
      const f = notes[i];
      const isLast = i === notes.length - 1;
      const dur = isLast ? 0.42 : 0.16;

      // Warm brass horn: sawtooth + slight detuned companion through blooming lowpass filter.
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2.1;
      filter.frequency.setValueAtTime(520, t);
      filter.frequency.exponentialRampToValueAtTime(isLast ? 2200 : 1850, t + 0.045);
      filter.frequency.exponentialRampToValueAtTime(980, t + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(isLast ? 0.125 : 0.1, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(f * 0.992, t);
      osc1.frequency.exponentialRampToValueAtTime(f, t + 0.02);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(f * 1.004, t);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(g);
      g.connect(sfxBus);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + dur + 0.03);
      osc2.stop(t + dur + 0.03);
    }
  }

  function playBeanmap(step) {
    const now = ctx.currentTime;
    // Brief pressurized espresso steam hiss.
    playNoiseBurst({
      time: now,
      duration: 0.28,
      attack: 0.025,
      filterType: 'bandpass',
      freq: 2200,
      freqEnd: 4100,
      Q: 1.4,
      gain: 0.085,
    });
    playNoiseBurst({
      time: now + 0.04,
      duration: 0.22,
      attack: 0.03,
      filterType: 'highpass',
      freq: 4600,
      Q: 0.8,
      gain: 0.035,
    });
    // Warm espresso pour bubbles.
    const dropBase = 480 + (step % 3) * 45;
    playTone({ type: 'sine', freq: dropBase, freqEnd: dropBase * 1.45, time: now + 0.19, attack: 0.005, duration: 0.055, gain: 0.05 });
    playTone({ type: 'sine', freq: dropBase * 1.15, freqEnd: dropBase * 1.68, time: now + 0.26, attack: 0.005, duration: 0.055, gain: 0.055 });
    // Warm ceramic cup clink.
    const clinkT = now + 0.34;
    playTone({ type: 'sine', freq: 2180, time: clinkT, attack: 0.002, duration: 0.22, gain: 0.07 });
    playTone({ type: 'sine', freq: 3420, time: clinkT, attack: 0.002, duration: 0.15, gain: 0.035 });
  }

  function playCrossboard(step) {
    const now = ctx.currentTime;
    const shift = 1 + (step % 4) * 0.04;
    // Crisp wooden shogi/chess piece pickup clack.
    playNoiseBurst({ time: now, duration: 0.022, freq: 1950 * shift, Q: 2.6, gain: 0.085 });
    playTone({ type: 'triangle', freq: 720 * shift, freqEnd: 310, time: now, attack: 0.002, duration: 0.036, gain: 0.095 });
    playTone({ type: 'sine', freq: 1480 * shift, freqEnd: 920, time: now, attack: 0.002, duration: 0.028, gain: 0.055 });

    // Authoritative wooden board drop snap ~115ms later (plus a crisp double-jump king chime on step 2).
    const dropT = now + 0.115;
    playNoiseBurst({ time: dropT, duration: 0.03, freq: 1450 * shift, freqEnd: 780, Q: 2.0, gain: 0.11 });
    playTone({ type: 'triangle', freq: 320 * shift, freqEnd: 145, time: dropT, attack: 0.002, duration: 0.065, gain: 0.14 });
    playTone({ type: 'sine', freq: 1220 * shift, freqEnd: 640, time: dropT, attack: 0.002, duration: 0.042, gain: 0.07 });
    if (step % 4 === 2) {
      const hop2 = now + 0.225;
      playNoiseBurst({ time: hop2, duration: 0.025, freq: 1620, freqEnd: 860, Q: 2.2, gain: 0.10 });
      playTone({ type: 'triangle', freq: 410, freqEnd: 210, time: hop2, attack: 0.002, duration: 0.055, gain: 0.12 });
      playMarimba(1046.5, hop2 + 0.055, 0.09, 0.28);
    }
  }

  function playMockfinch(step) {
    const now = ctx.currentTime;
    const base = [1320, 1480, 1568][step % 3];
    // Bright finch double-chirp followed by a warm debrief chime.
    playTone({ type: 'sine', freq: base, freqEnd: base * 1.24, time: now, attack: 0.006, duration: 0.072, gain: 0.075 });
    playTone({ type: 'sine', freq: base * 1.14, freqEnd: base * 1.36, time: now + 0.088, attack: 0.006, duration: 0.085, gain: 0.08 });
    playMarimba(step % 3 === 2 ? 1046.5 : 783.99, now + 0.16, 0.11, 0.34);
  }

  function playLikeso(step) {
    const now = ctx.currentTime;
    const tones = [587.33, 659.25, 880.0];
    // Crisp UI slider tick followed by a prototype preview chime.
    playNoiseBurst({ time: now, duration: 0.022, freq: 2100 + (step % 3) * 240, Q: 2.4, gain: 0.065 });
    playTone({ type: 'triangle', freq: 440 + (step % 3) * 90, freqEnd: 660 + (step % 3) * 110, time: now + 0.012, attack: 0.004, duration: 0.068, gain: 0.08 });
    playMarimba(tones[step % 3], now + 0.085, 0.105, 0.32);
    if (step % 3 === 2) playMarimba(1174.66, now + 0.17, 0.11, 0.38);
  }

  function playFallbackExhibit() {
    const now = ctx.currentTime;
    playNoiseBurst({ time: now, duration: 0.02, freq: 1800, Q: 2.2, gain: 0.065 });
    playTone({ type: 'triangle', freq: 540, freqEnd: 260, time: now, attack: 0.002, duration: 0.032, gain: 0.07 });
    playMarimba(659.25, now + 0.05, 0.095, 0.3);
  }

  // ---------- Public API ----------

  function unlock() {
    if (muted) return false;
    const wasNew = !ctx || ctx.state === 'closed';
    if (!ensureContext()) return false;
    clearPendingSuspend();
    try {
      const wasSuspended = ctx.state === 'suspended';
      if (wasSuspended) {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
      if (!isHidden && (wasNew || wasSuspended || !ambActive)) {
        const now = ctx.currentTime;
        if (master) rampParam(master.gain, 1, now, 0.04);
        if (amb) {
          if (ambMaster) rampParam(ambMaster.gain, AMBIENT_TARGET_GAIN, now, 1.1);
          ambActive = true;
          applyMoodToAmbience(currentMood, wasNew ? 0.08 : 0.4);
        } else {
          scheduleAmbientBuild();
        }
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function isRunning() {
    return !!(ctx && ctx.state === 'running' && !muted);
  }

  function isMuted() {
    return !!muted;
  }

  function setMuted(nextMuted) {
    muted = !!nextMuted;
    writeMuted(muted);

    if (muted) {
      stopCrickets();
      clearPendingSuspend();
      clearPendingAmbientBuild();
      ambActive = false;
      if (ctx && master) {
        try {
          const now = ctx.currentTime;
          rampParam(master.gain, 0, now, 0.06);
          if (ambMaster) rampParam(ambMaster.gain, 0, now, 0.06);
        } catch (_) {}
      }
    } else {
      if (unlock() && ctx && master && !isHidden) {
        try {
          const now = ctx.currentTime;
          rampParam(master.gain, 1, now, 0.06);
          if (amb) {
            if (ambMaster) rampParam(ambMaster.gain, AMBIENT_TARGET_GAIN, now, 0.8);
            ambActive = true;
          } else {
            scheduleAmbientBuild();
          }
        } catch (_) {}
      }
    }
    return muted;
  }

  function toggleMute() {
    const next = setMuted(!muted);
    if (!next) playConfirmChime();
    return next;
  }

  function setMood(mood) {
    if (!VALID_MOODS[mood]) return;
    currentMood = mood;
    if (!ctx || !amb) return;
    try {
      applyMoodToAmbience(currentMood, 0.9);
    } catch (_) {}
  }

  function setHidden(hidden) {
    isHidden = !!hidden;
    clearPendingSuspend();
    if (!ctx) return;

    if (isHidden) {
      stopCrickets();
      clearPendingAmbientBuild();
      ambActive = false;
      try {
        const now = ctx.currentTime;
        if (ambMaster) rampParam(ambMaster.gain, 0, now, 0.05);
        if (master) rampParam(master.gain, 0, now, 0.05);
      } catch (_) {}
      suspendTimer = setTimeout(() => {
        suspendTimer = null;
        if (isHidden && ctx && ctx.state === 'running') {
          try {
            const p = ctx.suspend();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch (_) {}
        }
      }, 75);
    } else if (!muted) {
      try {
        if (ctx.state === 'suspended') {
          const p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        const now = ctx.currentTime;
        if (master) rampParam(master.gain, 1, now, 0.08);
        if (amb) {
          if (ambMaster) rampParam(ambMaster.gain, AMBIENT_TARGET_GAIN, now, 0.65);
          ambActive = true;
          if (currentMood === 'dusk') scheduleCrickets();
        } else {
          scheduleAmbientBuild();
        }
      } catch (_) {}
    }
  }

  function bark() {
    if (muted || isHidden) return;
    if (!unlock()) return;
    try {
      synthBark();
    } catch (_) {}
  }

  function barkIfReady(distant = false) {
    if (!isRunning() || isHidden) return;
    try {
      synthBark(distant);
    } catch (_) {}
  }

  function speechPip(word, seed) {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      if (now - lastPipTime < 0.065) return;

      const raw = typeof word === 'string' ? word.trim() : '';
      if (raw && !/[a-zA-Z0-9]/.test(raw)) return;
      lastPipTime = now;

      // Friendly warm Animal Crossing-style voice in a cozy pentatonic baritone-tenor pocket.
      const scale = [196.0, 220.0, 246.94, 261.63, 293.66, 329.63]; // G3 A3 B3 C4 D4 E4
      const h = hashString((raw || 'ok') + ':' + (seed | 0));
      const base = scale[h % scale.length];
      const lenTrim = raw ? clamp(1.06 - raw.length * 0.012, 0.92, 1.06) : 1.0;
      const freq = base * lenTrim;
      const isQuestion = raw.endsWith('?');
      const endFreq = isQuestion ? freq * 1.12 : freq * (0.95 + ((h >>> 4) % 7) * 0.012);
      const dur = 0.056 + ((h >>> 8) % 4) * 0.006;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.014);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

      const vowel = ctx.createBiquadFilter();
      vowel.type = 'bandpass';
      vowel.frequency.setValueAtTime(680 + ((h >>> 12) % 6) * 55, now);
      vowel.Q.value = 1.8;

      const body = ctx.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.value = 1350;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.095, now + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(vowel);
      vowel.connect(body);
      body.connect(g);
      g.connect(sfxBus);

      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {}
  }

  function step(surface, speed) {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      if (now - lastStepTime < 0.065) return;
      lastStepTime = now;
      pawFlip = -pawFlip;

      const spd = typeof speed === 'number' && Number.isFinite(speed) ? speed : 2.8;
      const vel = 0.55 + 0.45 * clamp((spd - 0.75) / 4.5, 0, 1);
      const jitter = (1 + pawFlip * 0.04) * (0.95 + Math.random() * 0.1);

      if (surface === 'water') {
        playNoiseBurst({ time: now, duration: 0.048, freq: 2400 * jitter, freqEnd: 1400, Q: 2.0, gain: 0.055 * vel });
        playTone({ type: 'sine', freq: 620 * jitter, freqEnd: 1120 * jitter, time: now + 0.006, attack: 0.004, duration: 0.045, gain: 0.042 * vel });
      } else if (surface === 'grass') {
        playNoiseBurst({ time: now, duration: 0.048, freq: 1550 * jitter, freqEnd: 950, Q: 1.1, gain: 0.048 * vel });
        playTone({ type: 'sine', freq: 115 * jitter, freqEnd: 68, time: now, attack: 0.004, duration: 0.032, gain: 0.03 * vel });
      } else {
        // stone (default): warm crisp paw tap
        playTone({ type: 'triangle', freq: 255 * jitter, freqEnd: 120, time: now, attack: 0.002, duration: 0.03, gain: 0.052 * vel });
        playNoiseBurst({ time: now, duration: 0.018, freq: 1750 * jitter, Q: 2.2, gain: 0.042 * vel });
      }
    } catch (_) {}
  }

  function land(surface) {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      const offsets = [0, 0.038];
      for (let i = 0; i < offsets.length; i++) {
        const t = now + offsets[i];
        const scale = i === 0 ? 1.0 : 0.72;
        if (surface === 'water') {
          playNoiseBurst({ time: t, duration: 0.075, freq: 2100 - i * 300, freqEnd: 950, Q: 1.6, gain: 0.075 * scale });
          playTone({ type: 'sine', freq: 520 + i * 160, freqEnd: 980 + i * 140, time: t + 0.008, attack: 0.004, duration: 0.055, gain: 0.048 * scale });
        } else if (surface === 'grass') {
          playTone({ type: 'sine', freq: 128 - i * 18, freqEnd: 58, time: t, attack: 0.004, duration: 0.058, gain: 0.068 * scale });
          playNoiseBurst({ time: t, duration: 0.062, freq: 1350, freqEnd: 720, Q: 1.0, gain: 0.055 * scale });
        } else {
          playTone({ type: 'triangle', freq: 165 - i * 24, freqEnd: 70, time: t, attack: 0.003, duration: 0.055, gain: 0.08 * scale });
          playNoiseBurst({ time: t, duration: 0.025, freq: 1550, Q: 2.0, gain: 0.052 * scale });
        }
      }
    } catch (_) {}
  }

  function arrive(markId) {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      const pairs = [
        [523.25, 783.99], // C5 -> G5
        [587.33, 880.0],  // D5 -> A5
        [440.0, 659.25],  // A4 -> E5
        [392.0, 587.33],  // G4 -> D5
        [493.88, 739.99], // B4 -> F#5
      ];
      const pair = pairs[hashString(String(markId || 'yard')) % pairs.length];
      playMarimba(pair[0], now, 0.095, 0.36);
      playMarimba(pair[1], now + 0.1, 0.105, 0.48);
    } catch (_) {}
  }

  function bone(count, total) {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      // Cheerful 4-note ascending arpeggio fanfare (C5 E5 G5 C6).
      const arp = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < arp.length; i++) {
        playMarimba(arp[i], now + i * 0.072, 0.1 + i * 0.008, i === 3 ? 0.52 : 0.28);
      }
      if (total > 0 && count === total) {
        // Extra sparkle completion chord!
        const sparkT = now + 0.32;
        const chord = [1046.5, 1318.51, 1567.98, 2093.0];
        for (let i = 0; i < chord.length; i++) {
          playTone({
            type: 'sine',
            freq: chord[i],
            time: sparkT + i * 0.032,
            attack: 0.006,
            duration: 0.65,
            gain: 0.068 - i * 0.008,
          });
        }
      }
    } catch (_) {}
  }

  function ballToss() {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(445, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(255, now + 0.115);
      osc.frequency.exponentialRampToValueAtTime(385, now + 0.175);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.23);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.26);

      // Rubbery pop transient at onset.
      playTone({ type: 'triangle', freq: 130, freqEnd: 330, time: now, attack: 0.003, duration: 0.038, gain: 0.075 });
    } catch (_) {}
  }

  // One building springing up. Successive steps climb C major pentatonic, the key of the morning
  // pad and the bone fanfare. Size runs from 0 (a lamp post) to 1 (the tallest landmark), pan from
  // -1 to 1. Returns true if it sounded, so a crowded moment doesn't skip ahead in the tune.
  function pop(step, { pan = 0, size = 0.3, distance = 0 } = {}) {
    if (!isRunning() || isHidden) return false;
    try {
      const now = ctx.currentTime;
      // Pops that land on one frame ripple out like the bone fanfare. Any beyond three are dropped.
      const t = Math.max(now, lastPopTime + 0.07);
      if (t - now > 0.15) return false;
      lastPopTime = t;

      // Climb in overlapping threes (C D E, D E G, E G A...), then circle in the top octave.
      let degree = Math.floor(step / 3) + (step % 3);
      if (degree > 14) degree = 10 + (degree % 5);
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0]; // C4 D4 E4 G4 A4
      // Size drops whole octaves, so the tune keeps its notes. Laptop speakers lose anything under C3.
      let freq = scale[degree % 5] * 2 ** (Math.floor(degree / 5) - Math.round(size * 2));
      while (freq < 130) freq *= 2;

      const near = 1 / (1 + distance / 40);
      const level = near * (1 - degree * 0.025); // high notes carry further, so ease them down
      let out = sfxBus;
      if (typeof ctx.createStereoPanner === 'function') {
        out = ctx.createStereoPanner();
        out.pan.value = clamp(pan, -1, 1) * 0.7;
        out.connect(sfxBus);
      }

      if (size >= 0.5) {
        // Wooden thunk: a dull knock, then a round body that drops onto its note.
        playNoiseBurst({ time: t, duration: 0.028, freq: 950, freqEnd: 420, Q: 1.4, gain: 0.11 * level, dest: out });
        playTone({ type: 'triangle', freq: freq * 1.6, freqEnd: freq, freqTime: 0.03, time: t, attack: 0.004, duration: 0.2 + size * 0.12, gain: 0.15 * level, filterFreq: freq * 5, filterEnd: freq * 1.5, dest: out });
      } else {
        // Light pluck: a quick upward blip into a short marimba-like ring.
        playTone({ type: 'sine', freq: freq * 0.84, freqEnd: freq, freqTime: 0.014, time: t, attack: 0.004, duration: 0.17 + size * 0.16, gain: 0.085 * level, dest: out });
        playTone({ type: 'sine', freq: freq * 3.98, time: t, attack: 0.002, duration: 0.035, gain: 0.014 * level * near, dest: out });
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function exhibit(id, stepIndex) {
    if (muted || isHidden) return;
    if (!unlock()) return;
    try {
      const step = Number.isFinite(stepIndex) ? Math.abs(Math.floor(stepIndex)) : 0;
      if (id === 'ownthread') playOwnthread(step);
      else if (id === 'lantern-reader') playLanternReader(step);
      else if (id === 'lantern-podcasts') playLanternPodcasts(step);
      else if (id === 'beanmap') playBeanmap(step);
      else if (id === 'crossboard') playCrossboard(step);
      else if (id === 'mockfinch') playMockfinch(step);
      else if (id === 'likeso') playLikeso(step);
      else playFallbackExhibit();
    } catch (_) {}
  }

  function sniff() {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      if (lastSniffTime >= 0 && now - lastSniffTime < 2.8) return;
      lastSniffTime = now;
      const noiseBuf = getWhiteNoiseBuf(ctx);
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.115;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1550 + i * 220 + Math.random() * 140, t);
        bp.Q.value = 2.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.044, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
        src.connect(bp);
        bp.connect(g);
        g.connect(sfxBus);
        src.start(t, Math.random() * 0.2, 0.06);
        src.stop(t + 0.065);
      }
    } catch (_) {}
  }

  function scratch() {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      if (lastScratchTime >= 0 && now - lastScratchTime < 0.16) return;
      lastScratchTime = now;
      const noiseBuf = getWhiteNoiseBuf(ctx);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(720 + Math.random() * 180, now);
      lp.Q.value = 1.1;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.026, now + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(sfxBus);
      src.start(now, Math.random() * 0.25, 0.06);
      src.stop(now + 0.065);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(138 + Math.random() * 16, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.048);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, now);
      tg.gain.linearRampToValueAtTime(0.022, now + 0.006);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
      osc.connect(tg);
      tg.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.058);
    } catch (_) {}
  }

  function squeak() {
    if (muted || isHidden) return;
    if (!unlock()) return;
    try {
      const now = ctx.currentTime;
      const noiseBuf = getWhiteNoiseBuf(ctx);
      // Playful rubber squeaky-toy "squeak-squeak!" chirp pair.
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.118;
        const pMul = i === 0 ? 1 : 1.07;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1920 * pMul, t);
        osc.frequency.exponentialRampToValueAtTime(2740 * pMul, t + 0.036);
        osc.frequency.exponentialRampToValueAtTime(1660 * pMul, t + 0.088);

        const harm = ctx.createOscillator();
        harm.type = 'triangle';
        harm.frequency.setValueAtTime(3840 * pMul, t);
        harm.frequency.exponentialRampToValueAtTime(5100 * pMul, t + 0.036);
        harm.frequency.exponentialRampToValueAtTime(3120 * pMul, t + 0.088);

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2450 * pMul, t);
        bp.Q.value = 1.8;

        const g1 = ctx.createGain();
        g1.gain.setValueAtTime(0.0001, t);
        g1.gain.linearRampToValueAtTime(0.088, t + 0.011);
        g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.0001, t);
        g2.gain.linearRampToValueAtTime(0.024, t + 0.01);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

        osc.connect(g1);
        harm.connect(g2);
        g1.connect(bp);
        g2.connect(bp);
        bp.connect(sfxBus);

        osc.start(t);
        harm.start(t);
        osc.stop(t + 0.105);
        harm.stop(t + 0.09);

        // Soft rubber air-squeeze puff.
        const air = ctx.createBufferSource();
        air.buffer = noiseBuf;
        const abp = ctx.createBiquadFilter();
        abp.type = 'bandpass';
        abp.frequency.value = 2600;
        abp.Q.value = 2.2;
        const ag = ctx.createGain();
        ag.gain.setValueAtTime(0.0001, t);
        ag.gain.linearRampToValueAtTime(0.022, t + 0.008);
        ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);
        air.connect(abp);
        abp.connect(ag);
        ag.connect(sfxBus);
        air.start(t, Math.random() * 0.2, 0.055);
        air.stop(t + 0.06);
      }
    } catch (_) {}
  }

  function ballGrab() {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      // Soft quick rubber chomp + tiny happy mini-squeak blip.
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2060, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(2560, now + 0.048);
      osc.frequency.exponentialRampToValueAtTime(1820, now + 0.078);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + 0.02);
      g.gain.linearRampToValueAtTime(0.052, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.084);
      osc.connect(g);
      g.connect(sfxBus);
      osc.start(now + 0.02);
      osc.stop(now + 0.09);
    } catch (_) {}
  }

  function cameo(kind) {
    if (!isRunning() || isHidden) return;
    try {
      const now = ctx.currentTime;
      if (kind === 'robot') {
        // Cheerful Brightside helper three-note chirp.
        const notes = [880, 1174.66, 1567.98];
        notes.forEach((freq, i) => {
          const t = now + i * 0.068;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.09, t + 0.052);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.055, t + 0.009);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.064);
          osc.connect(g);
          g.connect(sfxBus);
          osc.start(t);
          osc.stop(t + 0.07);
        });
      } else if (kind === 'sushi') {
        // Warm wooden hyoshigi double clack from the sushi yatai cart.
        [0, 0.115].forEach((offset, i) => {
          const t = now + offset;
          const osc = ctx.createOscillator();
          const bp = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(i ? 1180 : 960, t);
          osc.frequency.exponentialRampToValueAtTime(i ? 740 : 620, t + 0.045);
          bp.type = 'bandpass';
          bp.frequency.value = i ? 1420 : 1140;
          bp.Q.value = 3.2;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.062, t + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
          osc.connect(bp);
          bp.connect(g);
          g.connect(sfxBus);
          osc.start(t);
          osc.stop(t + 0.06);
        });
      } else if (kind === 'llama') {
        // Warm inquisitive two-note hum from Llama Zorco.
        [392, 493.88].forEach((freq, i) => {
          const t = now + i * 0.095;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.linearRampToValueAtTime(freq * 1.06, t + 0.08);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.048, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
          osc.connect(g);
          g.connect(sfxBus);
          osc.start(t);
          osc.stop(t + 0.12);
        });
      } else if (kind === 'bicycle') {
        // Two rings of the pelican's thumb bell, each a bright strike with an inharmonic overtone.
        [0, 0.19].forEach(offset => {
          const t = now + offset;
          [[2093, 0.05, 0.42], [5650, 0.016, 0.2]].forEach(([freq, level, ring]) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(level, t + 0.004);
            g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
            osc.connect(g);
            g.connect(sfxBus);
            osc.start(t);
            osc.stop(t + ring + 0.01);
          });
        });
      }
    } catch (_) {}
  }

  window.TsukiSound = {
    unlock,
    isRunning,
    isMuted,
    setMuted,
    toggleMute,
    setMood,
    setHidden,
    bark,
    barkIfReady,
    speechPip,
    step,
    land,
    arrive,
    bone,
    ballToss,
    pop,
    exhibit,
    sniff,
    scratch,
    squeak,
    ballGrab,
    cameo,
  };
})();
