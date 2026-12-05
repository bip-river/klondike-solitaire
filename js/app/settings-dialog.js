/*
  Settings: preferences for play, look and sound, the same for every game and kept on this device. Each change
  applies as it's made, so it can be judged on the table behind the dialog; Done (or Escape) closes it.
*/
(function (Solitaire) {
  "use strict";

  const App = Solitaire.app;
  const { preferences: Preferences } = Solitaire;
  const { $, playSound } = App;

  let changed = false; // since the dialog opened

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
    changed = false;
    $("settings-dialog").showModal();
  }

  // A change in the dialog: kept, and shown on the table straight away.
  function applyChange() {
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
    changed = true;
    applyPreferences();
    App.savePreferences();
    App.computeLayout();
    App.clearSelection();
    App.clearHint();
    App.render({ animate: false });
  }

  // As the dialog closes, the table catches up: switching on the automatic moves may have some to make now. This
  // runs as Done is pressed or Escape cancels, not on the dialog's close event, which comes a moment later.
  function settingsClosed() {
    if (!changed) return;
    changed = false;
    App.announce("Settings saved.");
    App.saveGame();
    App.autoCompleteIfReady();
  }

  // Moving the volume plays a card tap at the new level, so it can be set by ear; letting go keeps it.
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
  $("settings-dialog").addEventListener("change", applyChange);
  $("settings-dialog").addEventListener("cancel", settingsClosed); // Escape
  $("settings-dialog").addEventListener("close", settingsClosed); // anything else that closes it
  $("close-settings").addEventListener("click", () => {
    settingsClosed();
    $("settings-dialog").close();
  });

  Object.assign(App, { applyPreferences });
})((globalThis.Solitaire = globalThis.Solitaire || {}));
