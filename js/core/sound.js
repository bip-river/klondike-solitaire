/*
  Card sounds, synthesized in the browser (no audio files): soft filtered noise for paper and felt,
  and gentle sine/triangle tones for chimes. A compressor keeps overlapping sounds smooth.
  Every game in the collection shares these.

  The table is calm by default: it sounds for what happens to the cards and for news worth hearing. The Lively
  feel adds sounds for touches that change nothing yet: picking a card up, choosing one, a hint, a choice of
  two places, and the pack swept up before a deal; and a crisper click for a free cell.
*/
(function (Solitaire) {
  "use strict";

  const PENTATONIC = [0, 2, 4, 7, 9];
  const LIVELY_ONLY = new Set(["lift", "select", "choose", "hint", "gather", "shuffle"]);

  // The sound to play for `kind` with the table's feel, or null for none.
  function voice(kind, feel) {
    if (feel === "lively") return kind;
    if (LIVELY_ONLY.has(kind)) return null;
    return kind === "cell" ? "move" : kind;
  }

  // getPreferences() returns the current { soundEnabled, soundVolume, feel }; it is read on every sound,
  // so changes in Settings apply at once.
  //
  // Returns { play, wake, away }. The page calls away() when it is hidden, and wake() on every touch, click and
  // key press: a browser lets a page start its sound only from one of those. On an iPhone, a page brought
  // back from the background can find its sound stuck: "interrupted" (Safari's own state), or claiming to run
  // while it stays silent, and resuming doesn't always bring it back. So the first touch after the page has
  // been away makes a new audio context, and closes the old one. A reload had been the only way back.
  function create(getPreferences) {
    let audioContext = null;
    let audioOutput = null;
    let noiseBuffer = null;
    let wasAway = false; // the page has been hidden since this context was made

    function build(AudioCtor) {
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

    function retire() {
      const old = audioContext;
      audioContext = audioOutput = noiseBuffer = null;
      wasAway = false;
      try {
        if (old.state !== "closed") old.close().catch(() => {});
      } catch (error) {
        // An old context that can't be closed is simply dropped.
      }
    }

    // The context to play on, asked to start if it isn't running ("suspended", or Safari's "interrupted").
    function getAudio() {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      if (audioContext && (wasAway || audioContext.state === "closed")) retire();
      if (!audioContext) build(AudioCtor);
      if (audioContext.state !== "running") audioContext.resume().catch(() => {});
      return audioContext;
    }

    function away() {
      if (audioContext) wasAway = true;
    }

    // A touch or key press: get sound that isn't running going again now, while the browser allows it, so the
    // next sound plays even when it comes a moment later (a card landing after its glide). Sound is first made
    // by the first sound, as it always was, never by a touch alone: making it draws on Math.random for the
    // noise, and drawing earlier would shift what the seeded behaviour check (tools/equivalence) deals.
    function wake() {
      const preferences = getPreferences();
      if (!audioContext || !preferences.soundEnabled || preferences.soundVolume <= 0) return;
      if (!wasAway && audioContext.state === "running") return;
      try {
        const ctx = getAudio();
        if (!ctx) return;
        // A silent sample started inside the touch is what lets sound start on older iPhones.
        const blip = ctx.createBufferSource();
        blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        blip.connect(ctx.destination);
        blip.start(0);
      } catch (error) {
        // Sound is optional; ignore devices that refuse audio.
      }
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

    // kind: what happened. rank: the card's rank, for a foundation chime. delay: seconds until it happens, as
    // when a card lands at the end of its glide. land: for sounds that start as a card sets off (a draw, an
    // undo), seconds until it lands. volume: play at this volume whatever the settings (the volume slider's
    // own sample). best: a win that set a personal best.
    function play(kind = "move", { rank = 1, delay = 0, land = 0, volume = null, best = false } = {}) {
      const preferences = getPreferences();
      const level = volume === null ? (preferences.soundEnabled ? preferences.soundVolume : 0) : volume;
      const sound = voice(kind, preferences.feel);
      if (level <= 0 || !sound) return;
      try {
        const ctx = getAudio();
        if (!ctx) return;
        audioOutput.gain.value = level / 100;
        const t = ctx.currentTime + 0.01 + Math.max(0, delay);
        switch (sound) {
          case "move":
            cardTap(ctx, t);
            break;
          case "cell": // a crisper click into a free cell
            hiss(ctx, { start: t, duration: 0.035, peak: 0.26, type: "bandpass", freq: 3300, q: 1.5 });
            tone(ctx, { freq: 260, endFreq: 170, start: t, duration: 0.05, peak: 0.14 });
            break;
          case "draw": // a paper swish off the stock, and the card landing in the waste
            hiss(ctx, { start: t, duration: 0.11, peak: 0.22, type: "bandpass", freq: 3200, endFreq: 1300, q: 1.1, attack: 0.02 });
            cardTap(ctx, t + Math.max(0.06, land), 0.6);
            break;
          case "recycle": // the waste swept back over into the stock
            hiss(ctx, { start: t, duration: 0.2, peak: 0.18, type: "bandpass", freq: 2800, endFreq: 900, q: 1, attack: 0.04 });
            cardTap(ctx, t + Math.max(0.12, land), 0.7);
            break;
          case "flip": // a small flick as a card turns over
            hiss(ctx, { start: t, duration: 0.06, peak: 0.2, type: "bandpass", freq: 1800, endFreq: 3400, q: 1.4, attack: 0.01 });
            tone(ctx, { freq: 660, endFreq: 880, type: "triangle", start: t + 0.02, duration: 0.08, peak: 0.04 });
            break;
          case "foundation":
            cardTap(ctx, t, 0.7);
            chime(ctx, t + 0.02, rank);
            break;
          case "gather": // the cards on the table swept up into the pack
            hiss(ctx, { start: t, duration: 0.45, peak: 0.1, type: "bandpass", freq: 900, endFreq: 2600, q: 0.9, attack: 0.15 });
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
          case "undo": // the swish played backwards, and the card settling back where it was
            hiss(ctx, { start: t, duration: 0.1, peak: 0.16, type: "bandpass", freq: 1200, endFreq: 2800, q: 1.1, attack: 0.05 });
            if (land > 0) cardTap(ctx, t + land, 0.45);
            break;
          case "invalid": // a soft, low "not there" bump
            tone(ctx, { freq: 196, endFreq: 147, start: t, duration: 0.16, peak: 0.16, attack: 0.01 });
            tone(ctx, { freq: 147, endFreq: 123, start: t + 0.09, duration: 0.18, peak: 0.1, attack: 0.01 });
            break;
          case "lost": // one soft, low bell: worth hearing, never alarming
            tone(ctx, { freq: 220, start: t, duration: 1.3, peak: 0.13, attack: 0.03 });
            tone(ctx, { freq: 440, type: "triangle", start: t, duration: 0.5, peak: 0.012, attack: 0.03 });
            tone(ctx, { freq: 330, start: t + 0.01, duration: 0.8, peak: 0.025, attack: 0.04 });
            break;
          case "stuck": // two soft falling notes: "that's all"
            tone(ctx, { freq: 392, start: t, duration: 0.5, peak: 0.1, attack: 0.02 });
            tone(ctx, { freq: 311, start: t + 0.22, duration: 0.8, peak: 0.1, attack: 0.02 });
            break;
          case "right": // a lesson answered well: two small notes rising, from the chimes' scale
            tone(ctx, { freq: 587, start: t, duration: 0.35, peak: 0.07 });
            tone(ctx, { freq: 784, start: t + 0.09, duration: 0.55, peak: 0.07 });
            tone(ctx, { freq: 1568, type: "triangle", start: t + 0.09, duration: 0.25, peak: 0.008 });
            break;
          case "wrong": // a lesson answer that wasn't the one: a gentle note leaning down
            tone(ctx, { freq: 330, endFreq: 294, start: t, duration: 0.45, peak: 0.07, attack: 0.02 });
            break;
          case "lift": // a card picked up: a faint brush of paper
            hiss(ctx, { start: t, duration: 0.05, peak: 0.07, type: "bandpass", freq: 2600, endFreq: 3800, q: 1.2, attack: 0.008 });
            break;
          case "select": // a card chosen: a light tick
            hiss(ctx, { start: t, duration: 0.025, peak: 0.09, type: "bandpass", freq: 4200, q: 2 });
            tone(ctx, { freq: 1320, type: "triangle", start: t, duration: 0.04, peak: 0.012 });
            break;
          case "choose": // two places fit: a small rising question
            tone(ctx, { freq: 523, start: t, duration: 0.18, peak: 0.05 });
            tone(ctx, { freq: 659, start: t + 0.1, duration: 0.28, peak: 0.05 });
            break;
          case "hint": // a soft, high bell where the hint lights up
            tone(ctx, { freq: 1175, start: t, duration: 0.5, peak: 0.04 });
            tone(ctx, { freq: 1568, start: t + 0.07, duration: 0.4, peak: 0.02 });
            break;
          case "win": // a rising arpeggio that settles on a warm chord; a personal best climbs one step higher
            [0, 4, 7, 12, 16, ...(best ? [19] : [])].forEach((semi, i) => {
              const freq = 392 * Math.pow(2, semi / 12);
              tone(ctx, { freq, start: t + i * 0.11, duration: 1.6, peak: 0.12 });
              tone(ctx, { freq: freq * 2, type: "triangle", start: t + i * 0.11, duration: 0.8, peak: 0.02 });
            });
            if (best) tone(ctx, { freq: 392 * 4, type: "triangle", start: t + 0.7, duration: 1.2, peak: 0.025 });
            break;
          default:
            cardTap(ctx, t);
        }
      } catch (error) {
        // Sound is optional; ignore devices that refuse audio.
      }
    }

    return { play, wake, away };
  }

  Solitaire.sound = { create, voice };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
