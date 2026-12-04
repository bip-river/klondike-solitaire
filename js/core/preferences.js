/*
  Device preferences shared by every game in the collection: tap behaviour, the Hint button,
  automatic moves home, saying when a move loses the deal, card text size, contrast, animation, sound, and the
  table's feel (calm, or lively with more sounds and motion). Saved values are checked before use, so a damaged
  or old save can't break the table.
*/
(function (Solitaire) {
  "use strict";

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mediaMatches = (query) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;

  // Contrast and animation follow the device's accessibility settings until the player chooses otherwise.
  function defaults() {
    return {
      textSize: "normal",
      highContrast: mediaMatches("(prefers-contrast: more)"),
      animationSpeed: mediaMatches("(prefers-reduced-motion: reduce)") ? 0 : 1,
      soundEnabled: true,
      soundVolume: 35,
      feel: "calm",
      tapMode: "auto",
      hints: true,
      autoFinish: true,
      warnLost: true,
    };
  }

  // `legacy` holds the hint and automatic-move choices from before they were preferences, when each game's save
  // kept its own; they apply only where the preferences don't have them yet.
  function sanitize(prefs, legacyAutoFoundation, legacy = {}) {
    const fallback = defaults();
    // Players who switched off the old double-tap "automatic foundation moves" keep the deliberate tap mode.
    const legacyTapMode = legacyAutoFoundation === false ? "select" : "auto";
    const earlier = (key, old) => (prefs && typeof prefs === "object" && key in prefs ? prefs[key] !== false : old !== false);
    const hints = earlier("hints", legacy.hints);
    const autoFinish = earlier("autoFinish", legacy.autoFinish);
    if (!prefs || typeof prefs !== "object") return { ...fallback, tapMode: legacyTapMode, hints, autoFinish };
    const speed = Number(prefs.animationSpeed);
    const volume = Number(prefs.soundVolume);
    return {
      textSize: prefs.textSize === "large" ? "large" : "normal",
      highContrast: typeof prefs.highContrast === "boolean" ? prefs.highContrast : fallback.highContrast,
      animationSpeed: prefs.animationSpeed != null && [0, 1, 1.5].includes(speed) ? speed : fallback.animationSpeed,
      soundEnabled: prefs.soundEnabled !== false,
      soundVolume: prefs.soundVolume != null && Number.isFinite(volume) ? clamp(volume, 0, 100) : fallback.soundVolume,
      feel: prefs.feel === "lively" ? "lively" : "calm",
      tapMode: prefs.tapMode === "auto" || prefs.tapMode === "select" ? prefs.tapMode : legacyTapMode,
      hints,
      autoFinish,
      warnLost: prefs.warnLost !== false,
    };
  }

  Solitaire.preferences = { defaults, sanitize };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
