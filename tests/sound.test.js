const test = require("node:test");
const assert = require("node:assert/strict");
require("./helpers.js");
require("../js/core/sound.js");

const { voice } = globalThis.Solitaire.sound;

test("a calm table sounds only for what happens to the cards and for news", () => {
  for (const kind of ["move", "draw", "recycle", "flip", "foundation", "deal", "undo", "invalid", "lost", "stuck", "right", "wrong", "win"]) {
    assert.equal(voice(kind, "calm"), kind, kind);
  }
  for (const kind of ["lift", "select", "choose", "hint", "gather", "shuffle"]) {
    assert.equal(voice(kind, "calm"), null, `${kind} is for the Lively table only`);
  }
  assert.equal(voice("cell", "calm"), "move", "a free cell takes the ordinary tap");
});

test("a lively table adds the touches", () => {
  for (const kind of ["lift", "select", "choose", "hint", "gather", "shuffle", "cell", "move", "win"]) {
    assert.equal(voice(kind, "lively"), kind, kind);
  }
});

test("a feel saved by an unknown version is calm", () => {
  assert.equal(voice("hint", undefined), null);
  assert.equal(voice("move", undefined), "move");
});

// A browser's audio, the way an iPhone behaves: a context starts only inside a touch, and one the page was
// away from comes back "interrupted", and stays that way whatever it is asked.
function phoneAudio() {
  const made = [];
  let touching = false;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (ctx) =>
    new Proxy(
      {},
      {
        get(target, key) {
          if (key in target) return target[key];
          if (key === "start") return () => ctx.started++;
          if (key === "connect" || key === "stop") return () => {};
          return (target[key] = param());
        },
      },
    );
  class FakeContext {
    constructor() {
      this.state = "suspended";
      this.sampleRate = 8000;
      this.currentTime = 0;
      this.started = 0; // sounds started on it, including the silent one that unlocks it
      this.stuck = false;
      this.destination = node(this);
      made.push(this);
    }
    createDynamicsCompressor() { return node(this); }
    createBiquadFilter() { return node(this); }
    createGain() { return node(this); }
    createOscillator() { return node(this); }
    createBufferSource() { return node(this); }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    resume() {
      if (touching && !this.stuck && this.state !== "closed") this.state = "running";
      return Promise.resolve();
    }
    close() {
      this.state = "closed";
      return Promise.resolve();
    }
  }
  const touch = (fn) => {
    touching = true;
    try { fn(); } finally { touching = false; }
  };
  // The phone sends the page to the background, and brings it back.
  const background = (sound) => {
    sound.away();
    for (const ctx of made) if (ctx.state !== "closed") Object.assign(ctx, { state: "interrupted", stuck: true });
  };
  return { FakeContext, made, touch, background };
}

function phoneSound(preferences = { soundEnabled: true, soundVolume: 35, feel: "calm" }) {
  const phone = phoneAudio();
  globalThis.AudioContext = phone.FakeContext;
  const sound = globalThis.Solitaire.sound.create(() => preferences);
  return { ...phone, sound, preferences };
}

test("sound is first made by a sound, not by a touch alone", () => {
  const { sound, made, touch } = phoneSound();
  touch(sound.wake);
  assert.equal(made.length, 0, "a touch that plays nothing makes no audio");
  touch(() => sound.play("move"));
  assert.equal(made.length, 1);
  assert.equal(made[0].state, "running");
  touch(sound.wake);
  assert.equal(made.length, 1, "a running context is kept");
});

test("sound first made outside a touch is started by the next one, so a card landing after it is heard", () => {
  const { sound, made, touch } = phoneSound();
  sound.play("foundation"); // a card sent home on its own once the deal has landed
  assert.equal(made[0].state, "suspended", "the phone won't start sound yet");
  touch(sound.wake);
  assert.equal(made.length, 1);
  assert.equal(made[0].state, "running");
  sound.play("move", { delay: 0.2 }); // after the touch, as a card lands
  assert.ok(made[0].started > 1, "the tap was scheduled on the running context");
});

test("after the page has been in the background, the next touch brings sound back", () => {
  const { sound, made, touch, background } = phoneSound();
  touch(() => sound.play("move"));
  assert.equal(made[0].state, "running");

  background(sound);
  touch(() => sound.play("move"));
  assert.equal(made.length, 2, "a new context, since the old one is stuck");
  assert.equal(made[0].state, "closed", "the stuck one is closed");
  assert.equal(made[1].state, "running");

  touch(() => sound.play("move"));
  assert.equal(made.length, 2, "only once per return");
});

test("a sound that comes before the first touch after a return waits for it, then plays", () => {
  const { sound, made, touch, background } = phoneSound();
  touch(() => sound.play("move"));
  background(sound);
  sound.play("lost"); // news that isn't a touch: the phone won't start sound yet
  assert.equal(made.length, 2);
  assert.equal(made[1].state, "suspended");
  touch(sound.wake);
  assert.equal(made.length, 2, "that new context is the one woken");
  assert.equal(made[1].state, "running");
});

test("a context the phone interrupted while the page stayed open is asked to resume", () => {
  const { sound, made, touch } = phoneSound();
  touch(() => sound.play("move"));
  made[0].state = "interrupted"; // a call, say, now over
  touch(() => sound.play("move"));
  assert.equal(made.length, 1);
  assert.equal(made[0].state, "running");
});

test("with sound off, nothing is made, and a touch leaves audio alone", () => {
  const { sound, made, touch, background, preferences } = phoneSound({ soundEnabled: false, soundVolume: 35, feel: "calm" });
  touch(() => sound.play("move"));
  assert.equal(made.length, 0);
  preferences.soundEnabled = true;
  touch(() => sound.play("move"));
  background(sound);
  preferences.soundVolume = 0; // all the way down is off
  touch(sound.wake);
  assert.equal(made.length, 1, "no new audio is made while sound is off");
  preferences.soundVolume = 35;
  touch(() => sound.play("move"));
  assert.equal(made.length, 2, "and it comes back fresh once sound is on again");
  assert.equal(made[1].state, "running");
});

test("a browser without Web Audio plays nothing, and nothing breaks", () => {
  delete globalThis.AudioContext;
  const sound = globalThis.Solitaire.sound.create(() => ({ soundEnabled: true, soundVolume: 35, feel: "calm" }));
  sound.wake();
  sound.play("win");
  sound.away();
});
