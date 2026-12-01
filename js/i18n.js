// UI translations. Static markup uses data-i18n / data-i18n-title / data-i18n-aria /
// data-i18n-placeholder attributes; dynamic text calls CityFinderI18n.t(key, params).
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

      "menu.multiplayer": "👥 Play with friends",
      "mp.nameTitle": "Your name",
      "mp.namePlaceholder": "e.g. Anna",
      "mp.nameNote": "Shown to the other players, up to 16 characters.",
      "mp.continue": "Continue",
      "mp.lobbyTitle": "Lobby",
      "mp.leave": "Leave",
      "mp.codeTitle": "Room code",
      "mp.invite": "Invite link",
      "mp.share": "Copy",
      "mp.shareMobile": "Share",
      "mp.shareText": "Join my CityFinder game! Room code {code}",
      "mp.copied": "Link copied – send it to your friends.",
      "mp.copyManually": "Copy the link and send it to your friends.",
      "mp.players": "Players",
      "mp.you": "you",
      "mp.hostTitle": "Host",
      "mp.kick": "Remove {name}",
      "mp.disconnected": "connection lost",
      "mp.rename": "Change name",
      "mp.settings": "Settings",
      "mp.start": "Start game",
      "mp.needPlayers": "Waiting for at least one more player…",
      "mp.waitStart": "Waiting for {name} to start the game…",
      "mp.connecting": "Connecting…",
      "mp.connectingText": "Connecting to the game server.",
      "mp.rejoining": "Rejoining the game…",
      "mp.backToMenu": "Back to menu",
      "mp.cancel": "Cancel",
      "mp.errTitle": "Can't join",
      "mp.err.notFound": "This game doesn't exist (any more). Ask for a new invite link.",
      "mp.err.full": "This game is full (6 players).",
      "mp.err.started": "This game has already started. You can join once it's over.",
      "mp.err.version": "You have a different version of the game than the host. Please reload the page.",
      "mp.err.busy": "The game server is busy right now. Please try again later.",
      "mp.err.unavailable": "The game server can't be reached. Please try again later.",
      "mp.err.file": "Playing with friends needs the hosted version of the game; it doesn't work from a local file.",
      "mp.err.lost": "The connection to the game server was lost.",
      "mp.err.default": "Something went wrong.",
      "mp.closedTitle": "Game ended",
      "mp.closed.hostLeft": "The host left, so the game has ended.",
      "mp.closed.idle": "The game was closed after 30 minutes without activity.",
      "mp.closed.shutdown": "The game server was restarted.",
      "mp.closed.hostReload": "You reloaded the page during the game, so it has ended for everyone.",
      "mp.kickedTitle": "Removed",
      "mp.kicked": "The host removed you from the game.",
      "mp.waitOthers": "Waiting for the others…",
      "mp.endRound": "End round",
      "mp.waitHost": "Waiting for {name}…",
      "mp.roundTitle": "Round {n} of {total} · {city}",
      "mp.player": "Player",
      "mp.round": "Round",
      "mp.total": "Total",
      "mp.reconnecting": "Connection lost – reconnecting…",
      "mp.rematch": "Rematch",
      "mp.toLobby": "Lobby",
      "mp.finalNoteHost": "Rematch: new cities, same players. Lobby: change the settings first.",
      "mp.finalNoteGuest": "{name} can start a rematch.",
      "mp.leaveConfirm": "Leave the game?",
      "mp.leaveConfirmHost": "Leave the game? It ends for everyone.",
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

      "menu.multiplayer": "👥 Mit Freunden spielen",
      "mp.nameTitle": "Dein Name",
      "mp.namePlaceholder": "z. B. Anna",
      "mp.nameNote": "Wird den anderen angezeigt, bis zu 16 Zeichen.",
      "mp.continue": "Weiter",
      "mp.lobbyTitle": "Lobby",
      "mp.leave": "Verlassen",
      "mp.codeTitle": "Raumcode",
      "mp.invite": "Einladungslink",
      "mp.share": "Kopieren",
      "mp.shareMobile": "Teilen",
      "mp.shareText": "Spiel mit mir CityFinder! Raumcode {code}",
      "mp.copied": "Link kopiert – schick ihn deinen Freunden.",
      "mp.copyManually": "Kopiere den Link und schick ihn deinen Freunden.",
      "mp.players": "Mitspielende",
      "mp.you": "du",
      "mp.hostTitle": "Gastgeber",
      "mp.kick": "{name} entfernen",
      "mp.disconnected": "Verbindung unterbrochen",
      "mp.rename": "Namen ändern",
      "mp.settings": "Einstellungen",
      "mp.start": "Spiel starten",
      "mp.needPlayers": "Warte auf mindestens eine weitere Person…",
      "mp.waitStart": "Warte, bis {name} das Spiel startet…",
      "mp.connecting": "Verbinde…",
      "mp.connectingText": "Verbindung zum Spielserver wird aufgebaut.",
      "mp.rejoining": "Zurück ins Spiel…",
      "mp.backToMenu": "Zurück zum Menü",
      "mp.cancel": "Abbrechen",
      "mp.errTitle": "Beitritt nicht möglich",
      "mp.err.notFound": "Dieses Spiel gibt es nicht (mehr). Frag nach einem neuen Einladungslink.",
      "mp.err.full": "Dieses Spiel ist voll (6 Personen).",
      "mp.err.started": "Dieses Spiel läuft schon. Du kannst beitreten, sobald es vorbei ist.",
      "mp.err.version": "Du hast eine andere Version des Spiels als der Gastgeber. Bitte lade die Seite neu.",
      "mp.err.busy": "Der Spielserver ist gerade ausgelastet. Bitte versuch es später noch einmal.",
      "mp.err.unavailable": "Der Spielserver ist nicht erreichbar. Bitte versuch es später noch einmal.",
      "mp.err.file": "Für das Spiel mit Freunden muss das Spiel über einen Webserver geöffnet sein, nicht als lokale Datei.",
      "mp.err.lost": "Die Verbindung zum Spielserver ist abgebrochen.",
      "mp.err.default": "Etwas ist schiefgelaufen.",
      "mp.closedTitle": "Spiel beendet",
      "mp.closed.hostLeft": "Der Gastgeber hat das Spiel verlassen, es ist beendet.",
      "mp.closed.idle": "Das Spiel wurde nach 30 Minuten ohne Aktivität geschlossen.",
      "mp.closed.shutdown": "Der Spielserver wurde neu gestartet.",
      "mp.closed.hostReload": "Du hast die Seite während des Spiels neu geladen, deshalb ist es für alle beendet.",
      "mp.kickedTitle": "Entfernt",
      "mp.kicked": "Der Gastgeber hat dich aus dem Spiel entfernt.",
      "mp.waitOthers": "Warte auf die anderen…",
      "mp.endRound": "Runde beenden",
      "mp.waitHost": "Warte auf {name}…",
      "mp.roundTitle": "Runde {n} von {total} · {city}",
      "mp.player": "Name",
      "mp.round": "Runde",
      "mp.total": "Gesamt",
      "mp.reconnecting": "Verbindung unterbrochen – verbinde neu…",
      "mp.rematch": "Revanche",
      "mp.toLobby": "Lobby",
      "mp.finalNoteHost": "Revanche: neue Städte, gleiche Runde. Lobby: vorher die Einstellungen ändern.",
      "mp.finalNoteGuest": "{name} kann eine Revanche starten.",
      "mp.leaveConfirm": "Spiel verlassen?",
      "mp.leaveConfirmHost": "Spiel verlassen? Es endet dann für alle.",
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
    document.querySelectorAll("[data-i18n-placeholder]").forEach((n) => { n.placeholder = t(n.dataset.i18nPlaceholder); });
  }

  const getLanguage = () => lang;
  const locale = () => LOCALES[lang];
  const formatNumber = (n, opts) => n.toLocaleString(LOCALES[lang], opts);

  window.CityFinderI18n = { LANGUAGES, detectLanguage, setLanguage, getLanguage, locale, formatNumber, t };
})();
