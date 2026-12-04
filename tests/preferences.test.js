const test = require("node:test");
const assert = require("node:assert/strict");
const { Preferences } = require("./helpers.js");

test("saved preferences are checked before use", () => {
  const prefs = Preferences.sanitize({ textSize: "huge", highContrast: "yes", animationSpeed: 7, soundEnabled: 0, soundVolume: 250, tapMode: "swipe" });
  const defaults = Preferences.defaults();
  assert.equal(prefs.textSize, "normal");
  assert.equal(prefs.highContrast, defaults.highContrast);
  assert.equal(prefs.animationSpeed, defaults.animationSpeed);
  assert.equal(prefs.soundEnabled, true, "only an explicit false turns sound off");
  assert.equal(prefs.soundVolume, 100, "volume is kept between 0 and 100");
  assert.equal(prefs.tapMode, "auto");
});

test("good preferences are kept as they are", () => {
  const chosen = { textSize: "large", highContrast: true, animationSpeed: 1.5, soundEnabled: false, soundVolume: 0, feel: "lively", tapMode: "select", hints: false, autoFinish: false, warnLost: false };
  assert.deepEqual(Preferences.sanitize(chosen), chosen);
});

test("saying when a move loses the deal is on unless it was turned off", () => {
  assert.equal(Preferences.sanitize(null).warnLost, true);
  assert.equal(Preferences.sanitize({ textSize: "large" }).warnLost, true, "preferences saved before it existed");
  assert.equal(Preferences.sanitize({ warnLost: "no" }).warnLost, true, "only an explicit false turns it off");
  assert.equal(Preferences.sanitize({ warnLost: false }).warnLost, false);
});

test("hint and automatic-move choices kept with each game before become preferences", () => {
  assert.deepEqual([Preferences.sanitize(null).hints, Preferences.sanitize(null).autoFinish], [true, true]);
  const moved = Preferences.sanitize({ textSize: "large" }, undefined, { hints: false, autoFinish: false });
  assert.deepEqual([moved.hints, moved.autoFinish], [false, false], "taken from the game's save the first time");
  const chosen = Preferences.sanitize({ hints: true, autoFinish: true }, undefined, { hints: false, autoFinish: false });
  assert.deepEqual([chosen.hints, chosen.autoFinish], [true, true], "a choice made in Settings wins");
});

test("players who turned off the old automatic foundation moves keep deliberate tapping", () => {
  assert.equal(Preferences.sanitize(null, false).tapMode, "select");
  assert.equal(Preferences.sanitize(null, true).tapMode, "auto");
  assert.equal(Preferences.sanitize(undefined).tapMode, "auto");
});

test("the table is calm unless Lively was chosen", () => {
  assert.equal(Preferences.defaults().feel, "calm");
  assert.equal(Preferences.sanitize(null).feel, "calm");
  assert.equal(Preferences.sanitize({ textSize: "large" }).feel, "calm", "preferences saved before it existed");
  assert.equal(Preferences.sanitize({ feel: "loud" }).feel, "calm");
  assert.equal(Preferences.sanitize({ feel: "lively" }).feel, "lively");
});
