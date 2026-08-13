/* audio.js — all sound is synthesised with WebAudio, so the game ships with
   zero audio assets. One master gain lets the player mute everything. */
'use strict';

const Sound = (() => {
  let ctx = null, master = null, musicGain = null, sfxGain = null;
  let enabled = Store.get('hb_sound', true);
  let musicTimer = null, musicStep = 0, musicOn = false, musicTrack = 'none';

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.9 : 0;
    master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.55; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.22; musicGain.connect(master);
  }

  /** Browsers block audio until a user gesture; call this from input handlers. */
  function unlock() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function env(node, t0, a, d, peak) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  /** One synth voice: oscillator -> gain -> destination bus. */
  function tone(o) {
    if (!ctx || !enabled) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(o.to, 1), t0 + (o.slide || o.dur));
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(o.filter, t0);
      if (o.filterTo) f.frequency.exponentialRampToValueAtTime(Math.max(o.filterTo, 40), t0 + o.dur);
      node.connect(f); node = f;
    }
    node.connect(gain);
    gain.connect(o.bus || sfxGain);
    env(gain, t0, o.attack || 0.004, o.dur, o.vol == null ? 0.3 : o.vol);
    osc.start(t0);
    osc.stop(t0 + o.dur + (o.attack || 0.004) + 0.05);
  }

  /** Filtered white noise — used for swings, hits and footsteps. */
  function noise(o) {
    if (!ctx || !enabled) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * (o.dur + 0.02)));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.freq || 1200, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(o.to, 60), t0 + o.dur);
    f.Q.value = o.q == null ? 1 : o.q;
    const gain = ctx.createGain();
    src.connect(f); f.connect(gain); gain.connect(sfxGain);
    env(gain, t0, o.attack || 0.003, o.dur, o.vol == null ? 0.3 : o.vol);
    src.start(t0);
    src.stop(t0 + o.dur + 0.06);
  }

  const sfx = {
    swing:   () => noise({ freq: 2400, to: 700, dur: 0.13, vol: 0.22, q: 0.8 }),
    hit:     () => { noise({ freq: 900, to: 200, dur: 0.11, vol: 0.4, q: 1.2 });
                     tone({ type: 'square', freq: 180, to: 70, dur: 0.09, vol: 0.18 }); },
    crit:    () => { noise({ freq: 1600, to: 260, dur: 0.16, vol: 0.45, q: 1 });
                     tone({ type: 'sawtooth', freq: 420, to: 110, dur: 0.15, vol: 0.2 }); },
    block:   () => tone({ type: 'square', freq: 1400, to: 900, dur: 0.07, vol: 0.16 }),
    hurt:    () => { tone({ type: 'sawtooth', freq: 300, to: 90, dur: 0.2, vol: 0.28 });
                     noise({ freq: 500, to: 150, dur: 0.16, vol: 0.2 }); },
    die:     () => { tone({ type: 'square', freq: 260, to: 60, dur: 0.4, vol: 0.25 });
                     noise({ freq: 700, to: 100, dur: 0.35, vol: 0.22 }); },
    cast:    () => { tone({ type: 'triangle', freq: 500, to: 1300, dur: 0.2, vol: 0.22 });
                     tone({ type: 'sine', freq: 900, to: 1800, dur: 0.22, vol: 0.14, delay: 0.03 }); },
    fire:    () => noise({ freq: 400, to: 1800, dur: 0.24, vol: 0.22, type: 'highpass' }),
    arrow:   () => noise({ freq: 1800, to: 500, dur: 0.1, vol: 0.16, q: 3 }),
    pickup:  () => { tone({ type: 'square', freq: 880, dur: 0.06, vol: 0.16 });
                     tone({ type: 'square', freq: 1320, dur: 0.09, vol: 0.16, delay: 0.06 }); },
    coin:    () => { tone({ type: 'square', freq: 1400, dur: 0.05, vol: 0.12 });
                     tone({ type: 'square', freq: 2100, dur: 0.07, vol: 0.1, delay: 0.05 }); },
    potion:  () => { tone({ type: 'sine', freq: 400, to: 900, dur: 0.22, vol: 0.22 });
                     tone({ type: 'sine', freq: 600, to: 1300, dur: 0.2, vol: 0.14, delay: 0.05 }); },
    level:   () => [0, 0.09, 0.18, 0.30].forEach((d, i) =>
                     tone({ type: 'square', freq: [523, 659, 784, 1047][i], dur: 0.22, vol: 0.2, delay: d })),
    quest:   () => [0, 0.11, 0.22].forEach((d, i) =>
                     tone({ type: 'triangle', freq: [659, 880, 1175][i], dur: 0.26, vol: 0.2, delay: d })),
    alert:   () => { tone({ type: 'square', freq: 520, dur: 0.05, vol: 0.1 });
                     tone({ type: 'square', freq: 780, dur: 0.07, vol: 0.1, delay: 0.05 }); },
    ui:      () => tone({ type: 'square', freq: 660, dur: 0.04, vol: 0.12 }),
    uiBack:  () => tone({ type: 'square', freq: 330, dur: 0.05, vol: 0.12 }),
    denied:  () => { tone({ type: 'square', freq: 200, dur: 0.07, vol: 0.15 });
                     tone({ type: 'square', freq: 150, dur: 0.1, vol: 0.15, delay: 0.07 }); },
    door:    () => { noise({ freq: 300, to: 120, dur: 0.4, vol: 0.22, type: 'lowpass', q: 0.5 }); },
    chest:   () => { noise({ freq: 900, to: 300, dur: 0.25, vol: 0.2 });
                     tone({ type: 'square', freq: 700, dur: 0.08, vol: 0.14, delay: 0.15 }); },
    boss:    () => { tone({ type: 'sawtooth', freq: 90, to: 40, dur: 1.1, vol: 0.3 });
                     noise({ freq: 220, to: 60, dur: 0.9, vol: 0.25, type: 'lowpass' }); },
    slam:    () => { tone({ type: 'sawtooth', freq: 140, to: 40, dur: 0.35, vol: 0.32 });
                     noise({ freq: 400, to: 80, dur: 0.3, vol: 0.3, type: 'lowpass' }); },
    step:    () => noise({ freq: 260, to: 160, dur: 0.05, vol: 0.05, type: 'lowpass', q: 0.7 })
  };

  function play(name) { if (ctx && enabled && sfx[name]) sfx[name](); }

  // --- ambient music: short looping arpeggio patterns, one per area mood ---
  const TRACKS = {
    village: { bpm: 96,  root: 55, scale: [0, 4, 7, 11, 12, 11, 7, 4], wave: 'triangle', bass: [0, 0, 5, 5, 3, 3, 7, 7] },
    wild:    { bpm: 104, root: 49, scale: [0, 3, 7, 10, 12, 10, 7, 3], wave: 'triangle', bass: [0, 0, 3, 3, 5, 5, 3, 3] },
    crypt:   { bpm: 72,  root: 41, scale: [0, 3, 6, 7, 12, 7, 6, 3],  wave: 'sine',     bass: [0, 0, 1, 1, 0, 0, 6, 6] },
    boss:    { bpm: 136, root: 45, scale: [0, 1, 7, 8, 12, 8, 7, 1],  wave: 'sawtooth', bass: [0, 0, 0, 6, 0, 0, 1, 1] }
  };

  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  function musicTick() {
    const t = TRACKS[musicTrack];
    if (!t || !ctx || !enabled) return;
    const i = musicStep % 8;
    tone({ type: t.wave, freq: midi(t.root + 24 + t.scale[i]), dur: 0.34, vol: 0.09,
           bus: musicGain, attack: 0.02 });
    if (i % 2 === 0) {
      tone({ type: 'square', freq: midi(t.root + t.bass[i]), dur: 0.42, vol: 0.07,
             bus: musicGain, attack: 0.01, filter: 700 });
    }
    if (musicTrack === 'boss' && i % 4 === 2) {
      noise({ freq: 3000, dur: 0.05, vol: 0.05, type: 'highpass' });
    }
    musicStep++;
  }

  function setMusic(track) {
    if (musicTrack === track) return;
    musicTrack = track;
    musicStep = 0;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    if (!track || track === 'none' || !musicOn) return;
    const beat = 60000 / TRACKS[track].bpm / 2;
    musicTimer = setInterval(musicTick, beat);
  }

  function startMusic() {
    musicOn = true;
    const t = musicTrack; musicTrack = 'none';
    setMusic(t === 'none' ? 'village' : t);
  }

  function toggle() {
    enabled = !enabled;
    Store.set('hb_sound', enabled);
    if (master) master.gain.value = enabled ? 0.9 : 0;
    return enabled;
  }

  return {
    unlock, play, setMusic, startMusic, toggle,
    get enabled() { return enabled; }
  };
})();
