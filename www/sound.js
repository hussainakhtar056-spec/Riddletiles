// Small synthesized sound effects (no audio files needed). Mute setting is remembered.
(() => {
  "use strict";
  const KEY = "riddletiles-sound";
  let enabled = localStorage.getItem(KEY) !== "off";
  let ctx = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // One short note: frequency (Hz), start delay (s), length (s), waveform, volume.
  function note(freq, delay = 0, len = 0.12, type = "sine", vol = 0.18, slideTo = null) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + len);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + len + 0.02);
  }

  const SOUNDS = {
    tap: () => note(660, 0, 0.07, "triangle", 0.14),
    untap: () => note(440, 0, 0.07, "triangle", 0.12),
    button: () => note(520, 0, 0.05, "sine", 0.1),
    wrong: () => {
      note(220, 0, 0.18, "square", 0.08, 160);
      note(180, 0.12, 0.22, "square", 0.08, 120);
    },
    hint: () => [880, 1175, 1568].forEach((f, i) => note(f, i * 0.06, 0.12, "sine", 0.12)),
    correct: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.09, 0.22, "triangle", 0.16)),
    streak: () => [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * 0.08, 0.28, "triangle", 0.16)),
    reward: () => [784, 988, 1175, 1568].forEach((f, i) => note(f, i * 0.07, 0.2, "sine", 0.14)),
  };

  window.Sound = {
    play(name) {
      if (!enabled || !SOUNDS[name]) return;
      try {
        SOUNDS[name]();
      } catch (e) {
        /* sound is optional */
      }
    },
    get enabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      localStorage.setItem(KEY, enabled ? "on" : "off");
      if (enabled) this.play("button");
      return enabled;
    },
  };
})();
