/* =========================================================
 * UNO Role (By Mrfarid) - Procedural Web Audio Engine
 * Soundtrack groove loop + full SFX suite (zero external MP3)
 * ========================================================= */
(function () {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let musicTimer = null;
  let beatStep = 0;
  let unlocked = false;
  let fastMode = false;

  const settings = () => (window.UnoStorage ? UnoStorage.getSettings() : { sfxEnabled: true, musicEnabled: true, volume: 0.55 });

  function initCtx() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      masterGain = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      applyVolumes();
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyVolumes() {
    if (!ctx) return;
    const s = settings();
    masterGain.gain.value = Math.max(0, Math.min(1, s.volume ?? 0.55));
    musicGain.gain.value = s.musicEnabled ? 0.24 : 0;
    sfxGain.gain.value = s.sfxEnabled ? 0.85 : 0;
  }

  function unlock() {
    if (!initCtx()) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    unlocked = true;
    applyVolumes();
    if (settings().musicEnabled && !musicTimer) startMusic();
  }

  function tone(freq, dur, type = "triangle", vol = 0.25, dest = sfxGain, delay = 0, slideTo = null) {
    if (!ctx || !dest) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur = 0.08, vol = 0.16, freq = 1800, dest = sfxGain, delay = 0) {
    if (!ctx || !dest) return;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = 1.4;
    const g = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t0);
  }

  // Groovy casino/lounge chord loop (Dm9 -> G13 -> Cmaj9 -> A7)
  const BASS = [73.42, 73.42, 98.0, 98.0, 65.41, 65.41, 55.0, 55.0];
  const CHORDS = [
    [293.66, 349.23, 440.0, 523.25],
    [246.94, 329.63, 392.0, 493.88],
    [261.63, 329.63, 392.0, 493.88],
    [220.0,  277.18, 329.63, 392.0]
  ];
  const MEL = [587.33, 0, 523.25, 440.0, 493.88, 0, 392.0, 440.0, 523.25, 0, 659.25, 587.33, 440.0, 392.0, 329.63, 0];

  function musicTick() {
    if (!ctx || !settings().musicEnabled || ctx.state !== "running") return;
    const step = beatStep % 16;
    const bar = Math.floor(step / 4);
    // Bass
    if (step % 2 === 0) {
      tone(BASS[Math.floor(step / 2)], 0.22, "triangle", 0.34, musicGain);
    }
    // Electric piano chords
    if (step % 4 === 0) {
      CHORDS[bar].forEach((n, idx) => tone(n, 0.55, "sine", 0.08, musicGain, idx * 0.015));
    }
    // Soft lead melody
    const m = MEL[step];
    if (m) tone(m, 0.16, "triangle", 0.085, musicGain);
    // Hi-hat pulse
    noise(0.035, step % 2 === 0 ? 0.045 : 0.025, 6500, musicGain);
    beatStep++;
  }

  function startMusic() {
    stopMusic();
    const interval = fastMode ? 210 : 275;
    musicTimer = setInterval(musicTick, interval);
  }

  function stopMusic() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  function setFastMode(isFast) {
    if (fastMode === isFast) return;
    fastMode = isFast;
    if (musicTimer && settings().musicEnabled) startMusic();
  }

  function play(name) {
    if (!unlocked) initCtx();
    if (!ctx || !settings().sfxEnabled) return;
    applyVolumes();
    switch (name) {
      case "click":   tone(680, 0.055, "sine", 0.14); break;
      case "deal":    noise(0.05, 0.14, 2400); tone(380, 0.04, "triangle", 0.06, sfxGain, 0, 260); break;
      case "place":   noise(0.075, 0.22, 1100); tone(210, 0.09, "triangle", 0.24, sfxGain, 0, 95); break;
      case "draw":    noise(0.07, 0.15, 2900); tone(320, 0.08, "sine", 0.09, sfxGain, 0, 480); break;
      case "shuffle":
        for (let i = 0; i < 6; i++) noise(0.04, 0.11, 2100 + i * 220, sfxGain, i * 0.045);
        break;
      case "tick":    tone(920, 0.04, "square", 0.08); break;
      case "urgent":  tone(1040, 0.07, "sawtooth", 0.12); tone(1280, 0.09, "sawtooth", 0.12, sfxGain, 0.09); break;
      case "error":   tone(210, 0.14, "sawtooth", 0.15, sfxGain, 0, 140); break;
      case "uno":
        tone(587.33, 0.12, "triangle", 0.28);
        tone(880, 0.28, "triangle", 0.30, sfxGain, 0.1);
        break;
      case "gimmick":
        tone(160, 0.28, "sawtooth", 0.28, sfxGain, 0, 58);
        noise(0.18, 0.25, 750);
        break;
      case "skill":
        tone(440, 0.12, "sine", 0.22);
        tone(659.25, 0.14, "triangle", 0.22, sfxGain, 0.08);
        tone(880, 0.26, "sine", 0.26, sfxGain, 0.16);
        break;
      case "shield":
        tone(520, 0.18, "triangle", 0.24, sfxGain, 0, 1080);
        tone(1040, 0.24, "sine", 0.18, sfxGain, 0.09, 680);
        break;
      case "burn":
        noise(0.35, 0.30, 620);
        tone(220, 0.28, "sawtooth", 0.16, sfxGain, 0, 90);
        break;
      case "rewind":
        tone(900, 0.28, "sawtooth", 0.16, sfxGain, 0, 180);
        tone(720, 0.24, "sine", 0.15, sfxGain, 0.14, 140);
        break;
      case "hack":
        [920, 1240, 760, 1520].forEach((f, i) => tone(f, 0.055, "square", 0.12, sfxGain, i * 0.045));
        break;
      case "lock":
        tone(480, 0.08, "square", 0.16);
        tone(240, 0.14, "square", 0.2, sfxGain, 0.07);
        break;
      case "win":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.36, "triangle", 0.26, sfxGain, i * 0.11));
        break;
      case "lose":
        [392.0, 349.23, 311.13, 261.63].forEach((f, i) => tone(f, 0.28, "sawtooth", 0.16, sfxGain, i * 0.14));
        break;
    }
  }

  function refreshSettings() {
    applyVolumes();
    if (unlocked) {
      if (settings().musicEnabled) {
        if (!musicTimer) startMusic();
      } else {
        stopMusic();
      }
    }
  }

  // Auto-unlock on first gesture
  document.addEventListener("pointerdown", () => { if (!unlocked) unlock(); }, { once: true });
  document.addEventListener("keydown", () => { if (!unlocked) unlock(); }, { once: true });

  window.UnoAudio = { unlock, play, startMusic, stopMusic, setFastMode, refreshSettings };
})();
