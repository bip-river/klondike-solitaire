/*
  Card sounds, synthesized in the browser (no audio files): soft filtered noise for paper and felt,
  and gentle sine/triangle tones for chimes. A compressor keeps overlapping sounds smooth.
  Every game in the collection shares these.
*/
(function (Solitaire) {
  "use strict";

  const PENTATONIC = [0, 2, 4, 7, 9];

  // getPreferences() returns the current { soundEnabled, soundVolume }; it is read on every sound,
  // so changes in Settings apply at once.
  function create(getPreferences) {
    let audioContext = null;
    let audioOutput = null;
    let noiseBuffer = null;

    function getAudio() {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      if (!audioContext) {
        audioContext = new AudioCtor();
        const compressor = audioContext.createDynamicsCompressor();
        compressor.threshold.value = -18;
        compressor.ratio.value = 4;
        const warmth = audioContext.createBiquadFilter();
        warmth.type = "lowpass";
        warmth.frequency.value = 6500;
        audioOutput = audioContext.createGain();
        audioOutput.connect(warmth);
        warmth.connect(compressor);
        compressor.connect(audioContext.destination);
        noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      audioOutput.gain.value = getPreferences().soundVolume / 100;
      return audioContext;
    }

    function envelope(ctx, start, peak, attack, duration) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      gain.connect(audioOutput);
      return gain;
    }

    function tone(ctx, { freq, endFreq, type = "sine", start, duration, peak, attack = 0.006 }) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      osc.connect(envelope(ctx, start, peak, attack, duration));
      osc.start(start);
      osc.stop(start + duration + 0.05);
    }

    function hiss(ctx, { start, duration, peak, type = "lowpass", freq, endFreq, q = 0.8, attack = 0.004 }) {
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(freq, start);
      if (endFreq) filter.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      source.connect(filter);
      filter.connect(envelope(ctx, start, peak, attack, duration));
      source.start(start, Math.random() * 0.5);
      source.stop(start + duration + 0.05);
    }

    // A soft card landing on felt: a short warm tap plus a faint low thump.
    function cardTap(ctx, start, loudness = 1) {
      hiss(ctx, { start, duration: 0.07, peak: 0.32 * loudness, freq: 2400, endFreq: 900 });
      tone(ctx, { freq: 170, endFreq: 110, start, duration: 0.08, peak: 0.18 * loudness });
    }

    // Foundation chimes climb a pentatonic scale from Ace to King, so building a suit sounds like a melody.
    function chime(ctx, start, rank, peak = 0.16) {
      const step = rank - 1;
      const semitones = 12 * Math.floor(step / 5) + PENTATONIC[step % 5];
      const freq = 392 * Math.pow(2, semitones / 12); // starts on G4
      tone(ctx, { freq, start, duration: 0.9, peak });
      tone(ctx, { freq: freq * 2, type: "triangle", start, duration: 0.45, peak: peak * 0.18 });
    }

    return function play(kind = "move", { rank = 1, delay = 0 } = {}) {
      const preferences = getPreferences();
      if (!preferences.soundEnabled || preferences.soundVolume <= 0) return;
      try {
        const ctx = getAudio();
        if (!ctx) return;
        const t = ctx.currentTime + 0.01 + delay;
        switch (kind) {
          case "move":
            cardTap(ctx, t);
            break;
          case "draw": // a paper swish off the stock
            hiss(ctx, { start: t, duration: 0.11, peak: 0.22, type: "bandpass", freq: 3200, endFreq: 1300, q: 1.1, attack: 0.02 });
            cardTap(ctx, t + 0.06, 0.6);
            break;
          case "flip": // a small flick as a hidden card turns over
            hiss(ctx, { start: t, duration: 0.06, peak: 0.2, type: "bandpass", freq: 1800, endFreq: 3400, q: 1.4, attack: 0.01 });
            tone(ctx, { freq: 660, endFreq: 880, type: "triangle", start: t + 0.02, duration: 0.08, peak: 0.04 });
            break;
          case "foundation":
            cardTap(ctx, t, 0.7);
            chime(ctx, t + 0.02, rank);
            break;
          case "shuffle": // a riffle of tiny ticks
            for (let i = 0; i < 14; i++) {
              hiss(ctx, { start: t + i * 0.026 + Math.random() * 0.008, duration: 0.035, peak: 0.12, type: "bandpass", freq: 2600 + Math.random() * 900, q: 1.2 });
            }
            cardTap(ctx, t + 0.4, 0.8);
            break;
          case "deal":
            cardTap(ctx, t, 0.45);
            break;
          case "undo": // the swish played backwards
            hiss(ctx, { start: t, duration: 0.1, peak: 0.16, type: "bandpass", freq: 1200, endFreq: 2800, q: 1.1, attack: 0.05 });
            break;
          case "invalid": // a soft, low "not there" bump
            tone(ctx, { freq: 196, endFreq: 147, start: t, duration: 0.16, peak: 0.16, attack: 0.01 });
            tone(ctx, { freq: 147, endFreq: 123, start: t + 0.09, duration: 0.18, peak: 0.1, attack: 0.01 });
            break;
          case "stuck": // two soft falling notes: "that's all"
            tone(ctx, { freq: 392, start: t, duration: 0.5, peak: 0.1, attack: 0.02 });
            tone(ctx, { freq: 311, start: t + 0.22, duration: 0.8, peak: 0.1, attack: 0.02 });
            break;
          case "win": // a rising arpeggio that settles on a warm chord
            [0, 4, 7, 12, 16].forEach((semi, i) => {
              const freq = 392 * Math.pow(2, semi / 12);
              tone(ctx, { freq, start: t + i * 0.11, duration: 1.6, peak: 0.12 });
              tone(ctx, { freq: freq * 2, type: "triangle", start: t + i * 0.11, duration: 0.8, peak: 0.02 });
            });
            break;
          default:
            cardTap(ctx, t);
        }
      } catch (error) {
        // Sound is optional; ignore devices that refuse audio.
      }
    };
  }

  Solitaire.sound = { create };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
