// UI translations. Static markup uses data-i18n / data-i18n-title / data-i18n-aria
// attributes; dynamic text calls CityFinderI18n.t(key, params).
(function () {
  "use strict";

  const STRINGS = {
    en: {
      "app.tagline": "How well do you know where the world's cities are?",
      "menu.play": "Play",
      "menu.options": "⚙ Options",
      "menu.best": "Your best with these settings: {score}",

      "options.title": "Options",
      "options.back": "Back",
      "options.cities": "Cities",
      "options.rounds": "Rounds",
      "options.timer": "Time per round",
      "options.noLimit": "No limit",
      "options.showCountry": "Show the country as a hint",
      "options.language": "Language",
      "options.rules": "Each guess scores up to 1000 points, decreasing with distance; guesses 2000 km or more away score 0. Answer within 2 seconds for full points, after that the score shrinks with time (down to half at the time limit).",
      "options.done": "Done",
      "options.poolCount": "{count} cities in this pool",

      "pool.capitals": "Capitals",
      "pool.large": "Large cities",
      "pool.mixed": "Mixed",

      "summary.rounds": "{n} rounds",
      "summary.perCity": "{s} s per city",
      "summary.noLimit": "no time limit",
      "summary.hint": "country hint",
      "summary.noHint": "no hint",

      "hud.find": "Find",
      "hud.fullPoints": "full points",
      "hud.round": "Round",
      "hud.score": "Score",
      "hud.quit": "Quit",
      "hud.quitTitle": "Back to menu",

      "game.hintStart": "Click to place your pin · double-click to answer instantly",
      "game.hintMove": "Click to move your pin · double-click to answer",
      "game.confirm": "Confirm guess",
      "game.next": "Next city →",
      "game.results": "See results →",
      "game.timeUp": "Time's up!",
      "game.noGuess": "No guess",
      "game.away": "{km} away",
      "game.tooFar": "{km} away – too far",
      "game.timePenalty": "{s} · −{points} for time",
      "game.noTimePenalty": "{s} · no time penalty",

      "map.label": "World map",
      "zoom.in": "Zoom in",
      "zoom.out": "Zoom out",
      "zoom.reset": "Reset view",

      "end.title": "Game over",
      "end.first": "First game with these settings!",
      "end.newBest": "New best! (previous: {score})",
      "end.best": "Best with these settings: {score}",
      "end.city": "City",
      "end.distance": "Distance",
      "end.time": "Time",
      "end.points": "Points",
      "end.again": "Play again",
      "end.menu": "Menu",
      "end.friend": "Friend",
      "end.youWin": "You beat your friend's {score} by {diff} points!",
      "end.youLose": "Your friend scored {score}, {diff} points more than you.",
      "end.tie": "A tie! Your friend also scored {score}.",

      "challenge.title": "🏁 A friend challenged you",
      "challenge.desc": "They scored {score} on these cities ({details}). Can you beat that?",
      "challenge.play": "Accept challenge",
      "challenge.dismiss": "Dismiss",
      "challenge.invalid": "This challenge link is broken or was made with a different version of the game.",

      "share.button": "🔗 Challenge a friend",
      "share.buttonBack": "🔗 Send your score back",
      "share.text": "I scored {score} in CityFinder ({n} cities). Can you beat me on the same cities?",
      "share.textBack": "I scored {score} against your {friend} in CityFinder ({n} cities). Try again?",
      "share.copied": "Link copied – send it to a friend so they can play the same cities.",
      "share.copyManually": "Copy this link and send it to a friend so they can play the same cities.",
      "share.fileNote": "Note: the game is opened from a local file, so the link only works where the game is hosted at the same address.",
      "share.linkLabel": "Challenge link",
    },

    de: {
      "app.tagline": "Wie gut weißt du, wo die Städte der Welt liegen?",
      "menu.play": "Spielen",
      "menu.options": "⚙ Einstellungen",
      "menu.best": "Dein Rekord mit diesen Einstellungen: {score}",

      "options.title": "Einstellungen",
      "options.back": "Zurück",
      "options.cities": "Städte",
      "options.rounds": "Runden",
      "options.timer": "Zeit pro Runde",
      "options.noLimit": "Kein Limit",
      "options.showCountry": "Land als Hinweis anzeigen",
      "options.language": "Sprache",
      "options.rules": "Jeder Tipp bringt bis zu 1000 Punkte, je nach Entfernung weniger; ab 2000 km gibt es 0 Punkte. Innerhalb der ersten 2 Sekunden gibt es volle Punkte, danach sinkt die Wertung mit der Zeit (bis auf die Hälfte am Zeitlimit).",
      "options.done": "Fertig",
      "options.poolCount": "{count} Städte in dieser Auswahl",

      "pool.capitals": "Hauptstädte",
      "pool.large": "Großstädte",
      "pool.mixed": "Gemischt",

      "summary.rounds": "{n} Runden",
      "summary.perCity": "{s} s pro Stadt",
      "summary.noLimit": "ohne Zeitlimit",
      "summary.hint": "mit Länderhinweis",
      "summary.noHint": "ohne Hinweis",

      "hud.find": "Finde",
      "hud.fullPoints": "volle Punkte",
      "hud.round": "Runde",
      "hud.score": "Punkte",
      "hud.quit": "Beenden",
      "hud.quitTitle": "Zurück zum Menü",

      "game.hintStart": "Klicken, um die Nadel zu setzen · Doppelklick antwortet sofort",
      "game.hintMove": "Klicken, um die Nadel zu verschieben · Doppelklick zum Antworten",
      "game.confirm": "Tipp bestätigen",
      "game.next": "Nächste Stadt →",
      "game.results": "Zum Ergebnis →",
      "game.timeUp": "Zeit abgelaufen!",
      "game.noGuess": "Kein Tipp",
      "game.away": "{km} entfernt",
      "game.tooFar": "{km} entfernt – zu weit",
      "game.timePenalty": "{s} · −{points} für Zeit",
      "game.noTimePenalty": "{s} · kein Zeitabzug",

      "map.label": "Weltkarte",
      "zoom.in": "Hineinzoomen",
      "zoom.out": "Herauszoomen",
      "zoom.reset": "Ansicht zurücksetzen",

      "end.title": "Spiel vorbei",
      "end.first": "Erstes Spiel mit diesen Einstellungen!",
      "end.newBest": "Neuer Rekord! (bisher: {score})",
      "end.best": "Rekord mit diesen Einstellungen: {score}",
      "end.city": "Stadt",
      "end.distance": "Entfernung",
      "end.time": "Zeit",
      "end.points": "Punkte",
      "end.again": "Nochmal spielen",
      "end.menu": "Menü",
      "end.friend": "Freund",
      "end.youWin": "Du hast die {score} deines Freundes um {diff} Punkte geschlagen!",
      "end.youLose": "Dein Freund hatte {score}, also {diff} Punkte mehr als du.",
      "end.tie": "Unentschieden! Dein Freund hatte auch {score}.",

      "challenge.title": "🏁 Du wurdest herausgefordert",
      "challenge.desc": "Dein Freund hat mit diesen Städten {score} Punkte erreicht ({details}). Schaffst du mehr?",
      "challenge.play": "Herausforderung annehmen",
      "challenge.dismiss": "Verwerfen",
      "challenge.invalid": "Dieser Herausforderungs-Link ist ungültig oder stammt aus einer anderen Version des Spiels.",

      "share.button": "🔗 Freund herausfordern",
      "share.buttonBack": "🔗 Ergebnis zurückschicken",
      "share.text": "Ich habe {score} Punkte in CityFinder erreicht ({n} Städte). Schaffst du mit denselben Städten mehr?",
      "share.textBack": "Ich habe {score} Punkte gegen deine {friend} in CityFinder erreicht ({n} Städte). Revanche?",
      "share.copied": "Link kopiert – schick ihn einem Freund, damit er dieselben Städte spielen kann.",
      "share.copyManually": "Kopiere diesen Link und schick ihn einem Freund, damit er dieselben Städte spielen kann.",
      "share.fileNote": "Hinweis: Das Spiel ist als lokale Datei geöffnet, der Link funktioniert nur dort, wo das Spiel unter derselben Adresse erreichbar ist.",
      "share.linkLabel": "Herausforderungs-Link",
    },
  };

  const LANGUAGES = Object.keys(STRINGS);
  const LOCALES = { en: "en-US", de: "de-DE" };
  let lang = "en";

  /** First supported language from the browser's preferences, else English. */
  function detectLanguage() {
    const prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
    for (const p of prefs) {
      const base = String(p).toLowerCase().split("-")[0];
      if (LANGUAGES.includes(base)) return base;
    }
    return "en";
  }

  function t(key, params) {
    const s = (STRINGS[lang] && STRINGS[lang][key]) ?? STRINGS.en[key] ?? key;
    return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m)) : s;
  }

  function setLanguage(l) {
    lang = LANGUAGES.includes(l) ? l : "en";
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
    document.querySelectorAll("[data-i18n-title]").forEach((n) => { n.title = t(n.dataset.i18nTitle); });
    document.querySelectorAll("[data-i18n-aria]").forEach((n) => { n.setAttribute("aria-label", t(n.dataset.i18nAria)); });
  }

  const getLanguage = () => lang;
  const locale = () => LOCALES[lang];
  const formatNumber = (n, opts) => n.toLocaleString(LOCALES[lang], opts);

  window.CityFinderI18n = { LANGUAGES, detectLanguage, setLanguage, getLanguage, locale, formatNumber, t };
})();
