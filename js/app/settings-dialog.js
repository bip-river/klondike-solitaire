/*
  Settings: preferences for play, look and sound, applied to the page and kept on this device.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { preferences: Preferences } = Solitaire;
  const { $, playSound } = App;

  // The preferences that change the page itself: text size, contrast, motion and the table's feel.
  function applyPreferences() {
    document.body.classList.toggle("large-text", App.preferences.textSize === "large");
    document.body.classList.toggle("high-contrast", App.preferences.highContrast);
    document.documentElement.style.setProperty("--motion-scale", String(App.preferences.animationSpeed));
    document.documentElement.dataset.feel = App.preferences.feel;
  }

  function openSettings() {
    $("tap-mode").value = App.preferences.tapMode;
    $("hints-enabled").checked = App.preferences.hints;
    $("auto-finish").checked = App.preferences.autoFinish;
    $("warn-lost").checked = App.preferences.warnLost;
    $("text-size").value = App.preferences.textSize;
    $("high-contrast").checked = App.preferences.highContrast;
    $("animation-speed").value = String(App.preferences.animationSpeed);
    // One control for sound: all the way down is off.
    $("sound-volume").value = String(App.preferences.soundEnabled ? App.preferences.soundVolume : 0);
    $("feel").value = App.preferences.feel;
    $("settings-dialog").showModal();
  }

  // Moving the volume plays a card tap at the new level, so it can be set by ear.
  let lastSample = 0;
  $("sound-volume").addEventListener("input", () => {
    const now = performance.now();
    if (now - lastSample < 90) return;
    lastSample = now;
    playSound("move", { volume: Number($("sound-volume").value) });
  });

  $("open-settings").addEventListener("click", () => {
    $("menu-dialog").close();
    openSettings();
  });

  $("save-settings").addEventListener("click", () => {
    const volume = Number($("sound-volume").value);
    App.preferences = Preferences.sanitize({
      tapMode: $("tap-mode").value,
      hints: $("hints-enabled").checked,
      autoFinish: $("auto-finish").checked,
      warnLost: $("warn-lost").checked,
      textSize: $("text-size").value,
      highContrast: $("high-contrast").checked,
      animationSpeed: Number($("animation-speed").value),
      soundEnabled: volume > 0,
      soundVolume: volume > 0 ? volume : App.preferences.soundVolume, // the last volume heard, for turning it back up
      feel: $("feel").value,
    });
    applyPreferences();
    $("settings-dialog").close();
    App.computeLayout();
    App.clearSelection();
    App.clearHint();
    App.render({ animate: false });
    App.announce("Settings saved.");
    App.saveGame();
    App.autoCompleteIfReady(); // switching on the automatic moves may have some to make now
  });

  $("cancel-settings").addEventListener("click", () => $("settings-dialog").close());

  Object.assign(App, { applyPreferences });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
