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
