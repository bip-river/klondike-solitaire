/*
  What the full version unlocks. The rules, every game and the plain hints are free; the Coach (hints that
  explain why a move helps, and more to come) is part of the full version.

  This is a stand-in until the App Store version adds the purchase: here everything is unlocked, except when
  the page is opened with ?free in its address, which shows the free version for testing.
*/
(function (Solitaire) {
  "use strict";

  const FEATURES = ["coach"];
  const freeVersion = typeof location !== "undefined" && /[?&]free(?:[=&]|$)/.test(location.search || "");

  Solitaire.unlock = {
    FEATURES,
    has: (feature) => !freeVersion && FEATURES.includes(feature),
  };
})((globalThis.Solitaire = globalThis.Solitaire || {}));
