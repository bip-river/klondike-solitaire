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
  const chosen = { textSize: "large", highContrast: true, animationSpeed: 1.5, soundEnabled: false, soundVolume: 0, tapMode: "select", coach: false };
  assert.deepEqual(Preferences.sanitize(chosen), chosen);
});

test("the Coach is on unless it was turned off", () => {
  assert.equal(Preferences.sanitize(null).coach, true);
  assert.equal(Preferences.sanitize({ coach: "no" }).coach, true, "only a deliberate false turns it off");
  assert.equal(Preferences.sanitize({ coach: false }).coach, false);
});

test("players who turned off the old automatic foundation moves keep deliberate tapping", () => {
  assert.equal(Preferences.sanitize(null, false).tapMode, "select");
  assert.equal(Preferences.sanitize(null, true).tapMode, "auto");
  assert.equal(Preferences.sanitize(undefined).tapMode, "auto");
});
