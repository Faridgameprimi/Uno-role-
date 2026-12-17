/* =====================================================================
 * Web Audio Engine v2 — Club Lounge Mastering + Adaptive Music + SFX
 * ===================================================================== */
window.UnoAudio = (function () {
  let ctx = null, master = null, comp = null, reverbNode = null, bgmGain = null, sfxGain = null;
  let state = window.UnoStorage.getAudio();
  let bgmTimer = null, bgmStep = 0, currentTrack = 'club';

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.008; comp.release.value = 0.16;

      master = ctx.createGain();
      master.gain.value = state.muted ? 0 : (state.volume ?? 0.42);
      master.connect(comp);
      comp.connect(ctx.destination);

      bgmGain = ctx.createGain(); bgmGain.gain.value = state.bgm ? (state.bgmVolume ?? 0.65) * 0.43 : 0; bgmGain.connect(master);
      sfxGain = ctx.createGain(); sfxGain.gain.value = state.sfx ? (state.sfxVolume ?? 0.92) : 0; sfxGain.connect(master);

      // Subtle club room impulse response
      try {
        const len = Math.floor(ctx.sampleRate * 0.55);
        const buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch);
          for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8) * 0.35;
        }
        reverbNode = ctx.createConvolver();
        reverbNode.buffer = buf;
        const rvGain = ctx.createGain(); rvGain.gain.value = 0.16;
        reverbNode.connect(rvGain); rvGain.connect(master);
      } catch (_) {}
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', vol = 0.18, slideTo = null, delay = 0, useReverb = false, bus = null) {
    const c = ensure(); if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(25, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    const out = bus || sfxGain;
    g.connect(out);
    if (useReverb && reverbNode) g.connect(reverbNode);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  function noise(dur, vol = 0.12, cutoff = 1800, q = 0.8, delay = 0, type = 'bandpass') {
    const c = ensure(); if (!c) return;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.value = cutoff; flt.Q.value = q;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(flt); flt.connect(g); g.connect(sfxGain);
    src.start(c.currentTime + delay);
  }

  function sfx(name) {
    if (state.muted || !state.sfx) return;
    ensure();
    switch (name) {
      case 'click':   tone(520, 0.05, 'triangle', 0.12, 340); break;
      case 'play':    noise(0.07, 0.18, 2200, 1.0); tone(300, 0.08, 'triangle', 0.14, 155); break;
      case 'draw':    noise(0.09, 0.14, 1400, 0.7); tone(210, 0.09, 'sine', 0.08, 340); break;
      case 'shuffle':
        for (let i = 0; i < 6; i++) noise(0.045, 0.11, 2100 + i * 240, 1.1, i * 0.042);
        break;
      case 'sort':
        [330, 392, 494, 587].forEach((f, i) => tone(f, 0.09, 'sine', 0.075, f * 1.03, i * 0.036, true));
        break;
      case 'stack':   tone(160, 0.22, 'sawtooth', 0.16, 75); tone(392, 0.18, 'triangle', 0.14, 523, 0.05, true); break;
      case 'shield':  tone(440, 0.24, 'sine', 0.16, 660, 0, true); tone(660, 0.3, 'triangle', 0.14, 880, 0.07, true); break;
      case 'fire':    noise(0.32, 0.24, 650, 0.6, 0, 'lowpass'); tone(150, 0.28, 'sawtooth', 0.16, 52); break;
      case 'rewind':  tone(640, 0.26, 'sine', 0.14, 210, 0, true); tone(460, 0.22, 'triangle', 0.12, 860, 0.14, true); break;
      case 'hack':    [880, 1175, 659, 1318].forEach((f, i) => tone(f, 0.07, 'square', 0.075, null, i * 0.055)); break;
      case 'slam':    tone(110, 0.36, 'triangle', 0.28, 36); noise(0.2, 0.22, 950, 0.7); break;
      case 'skill':   tone(350, 0.16, 'triangle', 0.15, 720, 0, true); tone(700, 0.22, 'sine', 0.14, 1050, 0.08, true); break;
      case 'uno':     [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.15, 'triangle', 0.17, null, i * 0.06, true)); break;
      case 'win':     [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.36, 'triangle', 0.2, null, i * 0.095, true)); break;
      case 'lose':    [330, 294, 262, 196].forEach((f, i) => tone(f, 0.28, 'sawtooth', 0.11, f * 0.94, i * 0.12, true)); break;
      case 'tick':    tone(940, 0.04, 'sine', 0.09); break;
      case 'join':    tone(523, 0.12, 'sine', 0.14, null, 0, true); tone(659, 0.16, 'sine', 0.14, null, 0.08, true); break;
      case 'chat':    tone(698, 0.08, 'sine', 0.09, 880); break;
      case 'error':   tone(210, 0.12, 'square', 0.12, 95); break;
      case 'urgent':  tone(880, 0.07, 'square', 0.11, 660); break;
      case 'deal':    noise(0.045, 0.10, 2600, 0.8); tone(440, 0.055, 'triangle', 0.08, 520); break;
      case 'place':   tone(360, 0.07, 'triangle', 0.13, 220); break;
      case 'burn':    noise(0.22, 0.18, 720, 0.6, 0, 'lowpass'); break;
      case 'lock':    tone(260, 0.12, 'square', 0.12, 520); tone(520, 0.16, 'sine', 0.10, 780, 0.08); break;
      case 'gimmick': tone(420, 0.11, 'sawtooth', 0.13, 180); noise(0.12, 0.12, 1300, 0.8); break;
      case 'ko':      tone(190, 0.48, 'sawtooth', 0.22, 48); noise(0.32, 0.24, 520, 0.5, 0, 'lowpass'); break;
      default: break;
    }
  }

  // Soft Rhodes-style club chords + upright bass groove
  const TRACKS = {
    club: {
      ms: 420,
      chords: [
        [220, 261.6, 329.6, 392],   // Am7
        [174.6, 220, 261.6, 329.6], // Fmaj7
        [196, 246.9, 293.7, 349.2], // G7
        [164.8, 196, 246.9, 293.7]  // Em7
      ],
      bass: [110, 110, 87.3, 87.3, 98, 98, 82.4, 98],
      mel: [0, 659.2, 0, 587.3, 523.3, 0, 493.9, 0]
    },
    tension: {
      ms: 330,
      chords: [
        [146.8, 174.6, 220, 261.6], // Dm7
        [130.8, 164.8, 196, 233.1], // C7
        [116.5, 146.8, 174.6, 220], // Bbmaj7
        [110, 138.6, 164.8, 220]    // A7
      ],
      bass: [73.4, 0, 73.4, 87.3, 65.4, 0, 65.4, 82.4],
      mel: [587.3, 0, 523.3, 587.3, 440, 0, 493.9, 0]
    },
    mercy: {
      ms: 255,
      chords: [
        [164.8, 196, 246.9], [164.8, 196, 246.9],
        [146.8, 174.6, 220], [130.8, 164.8, 196]
      ],
      bass: [82.4, 82.4, 98, 82.4, 73.4, 73.4, 65.4, 82.4],
      mel: [659.2, 659.2, 784, 659.2, 587.3, 0, 523.3, 659.2]
    }
  };

  function setTrack(name) {
    if (TRACKS[name]) currentTrack = name;
  }

  function startBgm(trackName) {
    if (trackName) setTrack(trackName);
    if (bgmTimer || state.muted || !state.bgm) return;
    ensure();
    bgmStep = 0;
    const tick = () => {
      if (state.muted || !state.bgm) { stopBgm(); return; }
      const tr = TRACKS[currentTrack] || TRACKS.club;
      const bar = Math.floor(bgmStep / 8) % tr.chords.length;
      const step = bgmStep % 8;
      // Soft pad on beat 1
      if (step === 0) {
        tr.chords[bar].forEach((f, idx) => {
          tone(f, (tr.ms * 6) / 1000, 'sine', 0.032, null, idx * 0.015, true, bgmGain);
        });
      }
      // Walking bass
      const bf = tr.bass[step];
      if (bf) tone(bf, (tr.ms * 0.85) / 1000, 'triangle', 0.095, bf * 0.99, 0, false, bgmGain);
      // Light brushed hat
      if (step % 2 === 1 && ctx) {
        const len = Math.floor(ctx.sampleRate * 0.032);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.08;
        const src = ctx.createBufferSource(); src.buffer = buf;
        const flt = ctx.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 5400;
        src.connect(flt); flt.connect(bgmGain); src.start();
      }
      // Sparse electric piano chime
      const mf = tr.mel[step];
      if (mf && bgmStep % 16 >= 8) {
        tone(mf, 0.24, 'sine', 0.045, null, 0, true, bgmGain);
      }
      bgmStep++;
      bgmTimer = setTimeout(tick, tr.ms);
    };
    tick();
  }

  function stopBgm() {
    if (bgmTimer) { clearTimeout(bgmTimer); bgmTimer = null; }
  }

  function setMuted(m) {
    state = window.UnoStorage.saveAudio({ muted: !!m });
    if (master) master.gain.value = state.muted ? 0 : state.volume;
    if (state.muted) stopBgm();
    else if (state.bgm) startBgm();
    return state;
  }
  function toggleMute() { return setMuted(!state.muted); }
  function toggleBgm() {
    state = window.UnoStorage.saveAudio({ bgm: !state.bgm });
    if (bgmGain) bgmGain.gain.value = state.bgm ? (state.bgmVolume ?? 0.65) * 0.43 : 0;
    if (!state.bgm) stopBgm(); else if (!state.muted) startBgm();
    return state;
  }
  function unlock() { ensure(); if (!state.muted && state.bgm) startBgm(); }

  return { sfx, startBgm, stopBgm, setTrack, toggleMute, toggleBgm, unlock, getState: () => state };
})();

// ---- Compatibility shims for engine.js & game controllers ----
(function () {
  const A = window.UnoAudio;
  A.play = function (name) {
    const map = {
      card_play: 'play', play: 'play', draw: 'draw', card_draw: 'draw',
      skip: 'click', reverse: 'rewind', shuffle: 'shuffle', sort: 'sort',
      stack: 'stack', draw_plus: 'stack', roulette: 'rewind',
      discard_all: 'fire', fire: 'fire', shield: 'shield', shield_block: 'shield',
      hacker: 'hack', hack: 'hack', rewind: 'rewind', skill: 'skill',
      bounty: 'lock', knockout: 'ko', ko: 'ko', uno: 'uno',
      win: 'win', lose: 'lose', tick: 'tick', click: 'click',
      join: 'join', chat: 'chat', slam: 'slam'
    };
    A.sfx(map[name] || name || 'click');
  };
  A.setFastMode = function (isFast) {
    A.setTrack(isFast ? 'mercy' : 'club');
  };
  A.refreshSettings = function () {
    const st = window.UnoStorage.getAudio();
    state = st;
    if (sfxGain) sfxGain.gain.value = (!st.muted && st.sfx) ? (st.sfxVolume ?? 0.92) : 0;
    if (master) master.gain.value = st.muted ? 0 : (st.volume ?? 0.42);
    if (bgmGain) bgmGain.gain.value = (!st.muted && st.bgm) ? (st.bgmVolume ?? 0.65) * 0.43 : 0;
    if (st.muted || !st.bgm) A.stopBgm();
    else A.startBgm();
  };
  A.toggleSfx = function () {
    const st = window.UnoStorage.getAudio();
    const next = window.UnoStorage.saveAudio({ sfx: !st.sfx });
    state = next;
    if (sfxGain) sfxGain.gain.value = (!next.muted && next.sfx) ? (next.sfxVolume ?? 0.92) : 0;
  };
})();
