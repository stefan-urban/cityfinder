// Live multiplayer games: lobby, synchronised rounds, scoreboards.
//
// The relay (server/relay.mjs) only manages rooms and forwards messages. The
// host's browser is the game master: it picks the cities, collects everyone's
// guesses, scores them with js/scoring.js and broadcasts the results. Cities
// travel as indices into CITYFINDER_CITIES (in the Countries mode, cfg.game
// "countries", into app.js's COUNTRIES), so everyone sees the names in their
// own language.
//
// Game messages, sent inside the relay's {t: "relay", data}:
//   host → all     start {cities, cfg: {game, timer, showCountry}, roster} · round {n} · answered {n, ids}
//                  result {n, rows} · end · lobby
//   host → one     sync {…}: the whole game, for a player who reconnected
//   player → host  guess {n, g: [lon, lat] | null, s: seconds}
(function () {
  "use strict";

  // Pin colours per seat; green stays reserved for the actual city.
  const COLORS = ["#e0484f", "#2f6fdb", "#e8a33d", "#8e44ad", "#16a2b8", "#d63384"];
  const MAX_PLAYERS = 6;
  const MIN_PLAYERS = 2;
  const COUNTDOWN_S = 3;
  const LATE_MS = 2500; // the host still accepts guesses this long after the timer ran out
  const MAX_ROUNDS = 50;
  const TIMERS = [0, 15, 30, 60];
  const ROUND_OPTIONS = [5, 10, 15, 20];
  const SESSION_KEY = "cityfinder.mp";
  const MEDALS = ["🥇", "🥈", "🥉"];

  function init(api) {
    const { el, t, fmt, fmt1, formatKm, countryName, targetName, CITIES, COUNTRIES, POOLS, store, saveStore, overlay, scoring } = api;
    const $ = (id) => document.getElementById(id);
    const ui = {
      nameForm: $("mp-name-form"), nameInput: $("mp-name-input"), nameBack: $("mp-name-back"),
      leave: $("mp-leave"), code: $("mp-code"), link: $("mp-link"), share: $("mp-share"), shareStatus: $("mp-share-status"),
      players: $("mp-players"), count: $("mp-count"), rename: $("mp-rename"),
      settingsHost: $("mp-settings-host"), settingsGuest: $("mp-settings-guest"), settingsSummary: $("mp-settings-summary"),
      showCountry: $("mp-show-country"), showCountryToggle: $("mp-show-country-toggle"), poolField: $("mp-pool-field"),
      start: $("mp-start"), startNote: $("mp-start-note"),
      msgTitle: $("mp-message-title"), msgText: $("mp-message-text"), msgBack: $("mp-message-back"),
      ticks: $("mp-ticks"), endRound: $("mp-end-round"), next: $("mp-next"),
      board: $("mp-board"), boardTitle: $("mp-board-title"), boardRows: $("mp-board-rows"),
      countdown: $("countdown"), countdownNum: $("countdown-num"), banner: $("mp-banner"),
      final: $("mp-final"), podium: $("mp-podium"), finalHead: $("mp-final-head"), finalRows: $("mp-final-rows"),
      rematch: $("mp-rematch"), toLobby: $("mp-to-lobby"), finalMenu: $("mp-final-menu"), finalNote: $("mp-final-note"),
    };

    const DATA_CHECK = api.checksum();
    let conn = null;
    let target = null;  // what the connection is for: { create: true } or { room }
    let session = null; // { room, id, token, host } once the server welcomed us
    let lobby = emptyLobby();
    let game = null;
    let view = null;    // "name" | "message" | "lobby" | "game" | "final"
    let afterName = null;
    let countdownTimer = 0;

    function emptyLobby() { return { players: [], settings: null, started: false }; }

    // ------------------------------------------------------------ helpers
    /** t() with a fallback key, for codes that come from the server. */
    function tr(key, fallback) {
      const s = t(key);
      return s === key ? t(fallback) : s;
    }

    const hostPlayer = () => lobby.players.find((p) => p.host);
    const hostName = () => (hostPlayer() || {}).name || "Host";
    const isConnected = (id) => !!(lobby.players.find((p) => p.id === id) || {}).connected;
    const colorOf = (p) => COLORS[p.color] || COLORS[0];
    const GAMES = ["cities", "countries"];
    const countriesGame = () => !!game && game.cfg.game === "countries";
    /** The cities or countries the game's indices point into. */
    const targetList = (g) => (g === "countries" ? COUNTRIES : CITIES);
    const targetOf = (n) => targetList(game.cfg.game)[game.cities[n]];

    function validSettings(s) {
      if (!s || typeof s !== "object") return null;
      if (!Object.prototype.hasOwnProperty.call(POOLS, s.pool)) return null;
      if (!ROUND_OPTIONS.includes(s.rounds) || !TIMERS.includes(s.timer)) return null;
      const g = GAMES.includes(s.game) ? s.game : "cities"; // rooms from before the Countries mode
      return { game: g, pool: s.pool, rounds: s.rounds, timer: s.timer, showCountry: !!s.showCountry };
    }

    /** Settings for a new room: the last multiplayer settings, else the single-player ones. */
    function defaultSettings() {
      const sp = api.settings;
      return validSettings(store.mpSettings)
        || validSettings({ game: sp.game, pool: sp.pool, rounds: sp.rounds, timer: sp.timer, showCountry: sp.showCountry })
        || { game: "cities", pool: "mixed", rounds: 10, timer: 30, showCountry: true };
    }
    const currentSettings = () => lobby.settings || defaultSettings();

    function settingsText(s) {
      const what = s.game === "countries" ? t("mode.countries") : t(POOLS[s.pool].label);
      return `${what} · ${api.settingsDetails(s.game, s.rounds, s.timer, s.showCountry)}`;
    }

    const validCoord = (g) => Array.isArray(g) && g.length === 2
      && Number.isFinite(g[0]) && Number.isFinite(g[1]) && Math.abs(g[0]) <= 180 && Math.abs(g[1]) <= 90;
    const round6 = (x) => Math.round(x * 1e6) / 1e6;

    function dot(color) {
      const d = document.createElement("i");
      d.className = "dot";
      d.style.background = color;
      return d;
    }

    // ------------------------------------------------------------ session storage / url
    function loadSaved(room) {
      try {
        const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
        return s && s.room === room ? s : null;
      } catch { return null; }
    }
    function saveSession() {
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ room: session.room, token: session.token })); } catch { /* ignore */ }
    }
    function forgetSession() {
      try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
    }
    function setHash(code) {
      history.replaceState(null, "", `${location.pathname}${location.search}#room=${code}`);
    }
    function clearHash() {
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    }
    const inviteUrl = () => `${location.href.split("#")[0]}#room=${session.room}`;

    // ------------------------------------------------------------ screens
    function showScreen(name) {
      api.showSetup();
      hideGameExtras();
      document.querySelectorAll(".mp-screen").forEach((s) => s.classList.toggle("hidden", s.id !== `mp-${name}`));
      view = name;
    }

    function hideGameExtras() {
      clearCountdown();
      [ui.board, ui.final, ui.ticks, ui.endRound, ui.next].forEach((n) => n.classList.add("hidden"));
    }

    function showMessage(title, text, button = t("mp.backToMenu")) {
      showScreen("message");
      ui.msgTitle.textContent = title;
      ui.msgText.textContent = text;
      ui.msgBack.textContent = button;
      ui.msgBack.focus();
    }

    function askName(next) {
      afterName = next;
      showScreen("name");
      ui.nameInput.value = store.mpName || "";
      ui.nameInput.focus();
      ui.nameInput.select();
    }

    function showLobby() {
      showScreen("lobby");
      ui.shareStatus.textContent = "";
      renderLobby();
    }

    function renderLobby() {
      if (!session) return;
      const me = session.id;
      ui.code.textContent = session.room;
      ui.link.value = inviteUrl();
      ui.share.textContent = api.canShareNatively() ? t("mp.shareMobile") : t("mp.share");
      ui.count.textContent = `${lobby.players.length} / ${MAX_PLAYERS}`;

      ui.players.replaceChildren(...lobby.players.map((p) => {
        const li = document.createElement("li");
        li.className = p.connected ? "player" : "player offline";
        if (!p.connected) li.title = t("mp.disconnected");
        li.appendChild(dot(colorOf(p)));
        const name = document.createElement("span");
        name.className = "player-name";
        name.textContent = p.name;
        li.appendChild(name);
        if (p.id === me) {
          const you = document.createElement("span");
          you.className = "muted";
          you.textContent = `(${t("mp.you")})`;
          li.appendChild(you);
        }
        if (p.host) {
          const crown = document.createElement("span");
          crown.className = "crown";
          crown.textContent = "👑";
          crown.title = t("mp.hostTitle");
          li.appendChild(crown);
        }
        if (session.host && !p.host) {
          const kick = document.createElement("button");
          kick.className = "kick";
          kick.textContent = "✕";
          kick.title = t("mp.kick", { name: p.name });
          kick.setAttribute("aria-label", kick.title);
          kick.addEventListener("click", () => conn && conn.send({ t: "kick", id: p.id }));
          li.appendChild(kick);
        }
        return li;
      }));

      const s = currentSettings();
      ui.settingsHost.classList.toggle("hidden", !session.host);
      ui.settingsGuest.classList.toggle("hidden", session.host);
      if (session.host) {
        document.querySelectorAll(".segmented[data-mp-setting]").forEach((group) => {
          const key = group.dataset.mpSetting;
          group.querySelectorAll("button").forEach((b) => b.classList.toggle("active", String(s[key]) === b.dataset.value));
        });
        ui.showCountry.checked = s.showCountry;
        ui.poolField.classList.toggle("hidden", s.game === "countries");
        ui.showCountryToggle.classList.toggle("hidden", s.game === "countries");
      } else {
        ui.settingsSummary.textContent = lobby.settings ? settingsText(lobby.settings) : "…";
      }

      const ready = lobby.players.filter((p) => p.connected).length >= MIN_PLAYERS;
      ui.start.classList.toggle("hidden", !session.host);
      ui.start.disabled = !ready;
      ui.startNote.textContent = !session.host ? t("mp.waitStart", { name: hostName() })
        : ready ? "" : t("mp.needPlayers");
    }

    function updateSettings(next) {
      const s = validSettings(next);
      if (!s || !session || !session.host) return;
      lobby.settings = s;
      store.mpSettings = s;
      saveStore();
      conn.send({ t: "settings", settings: s });
      renderLobby();
    }

    // ------------------------------------------------------------ connection
    function host() { start({ create: true }); }

    function join(room) {
      if (session && session.room === room) return;
      start({ room });
    }

    function start(what) {
      // After a reload: our seat's token (read before leave() clears it).
      const saved = what.room ? loadSaved(what.room) : null;
      if (saved) what.token = saved.token;
      leave();
      const url = window.CityFinderNet.defaultUrl();
      if (!url) {
        clearHash();
        showMessage(t("mp.errTitle"), t("mp.err.file"));
        return;
      }
      const go = () => {
        target = what;
        lobby = emptyLobby();
        showMessage(t("mp.connecting"), t("mp.connectingText"), t("mp.cancel"));
        conn = window.CityFinderNet.connect(url, { hello, onMessage, onStatus });
      };
      if (store.mpName) go();
      else askName(go);
    }

    /** First message after every (re)connect: create, join, or rejoin with our token. */
    function hello() {
      const name = store.mpName;
      if (session) return { t: "join", room: session.room, token: session.token, name, check: DATA_CHECK };
      if (target.create) return { t: "create", name, check: DATA_CHECK };
      return { t: "join", room: target.room, name, check: DATA_CHECK, token: target.token };
    }

    function onStatus(status) {
      if (status === "reconnecting") {
        ui.banner.textContent = t("mp.reconnecting");
        ui.banner.classList.remove("hidden");
      } else if (status === "open" || status === "reconnected") {
        ui.banner.classList.add("hidden");
      } else if (status === "unavailable") {
        endSession();
        showMessage(t("mp.errTitle"), t("mp.err.unavailable"));
      } else if (status === "lost") {
        endSession();
        showMessage(t("mp.closedTitle"), t("mp.err.lost"));
      }
    }

    function onMessage(m) {
      switch (m.t) {
        case "welcome": return onWelcome(m);
        case "lobby": return onLobby(m);
        case "relay": return onRelay(String(m.from), m.data);
        case "rejoined": if (session && session.host) sendSync(String(m.id)); return;
        case "kicked":
          endSession();
          return showMessage(t("mp.kickedTitle"), t("mp.kicked"));
        case "closed":
          endSession();
          return showMessage(t("mp.closedTitle"), tr(`mp.closed.${m.reason}`, "mp.closed.hostLeft"));
        case "error":
          // Errors about a single message (a race, e.g. kicking someone who just left) aren't fatal.
          if (session && ["invalid", "notHost", "notInRoom"].includes(m.code)) return;
          endSession();
          return showMessage(t("mp.errTitle"), tr(`mp.err.${m.code}`, "mp.err.default"));
        default:
      }
    }

    function onWelcome(m) {
      const fresh = !session;
      session = { room: m.room, id: String(m.id), token: m.token, host: !!m.host };
      saveSession();
      setHash(session.room);

      if (session.host && m.started && !game) {
        // The host reloaded mid-game: the game itself lived in the old page.
        conn.send({ t: "leave" });
        endSession();
        showMessage(t("mp.closedTitle"), t("mp.closed.hostReload"));
        return;
      }
      if (session.host && fresh && target.create) conn.send({ t: "settings", settings: defaultSettings() });
      if (game) {
        // Back after a dropped connection. Guests get a sync from the host;
        // a returning host re-sends the game so lost guesses can be resent.
        if (session.host) sendSync();
        return;
      }
      if (m.started) {
        showMessage(t("mp.rejoining"), "", t("mp.backToMenu"));
        return;
      }
      showLobby();
    }

    function onLobby(m) {
      lobby = {
        players: (Array.isArray(m.players) ? m.players : []).map((p) => ({
          id: String(p.id), name: String(p.name), color: Number(p.color) || 0, host: !!p.host, connected: !!p.connected,
        })),
        settings: validSettings(m.settings),
        started: !!m.started,
      };
      if (view === "lobby") renderLobby();
      if (!game) return;
      renderTicks();
      if (view === "game" && game.phase === "result") renderBoard();
      if (view === "final") renderFinalButtons();
      if (session.host) maybeFinishRound(); // someone left: maybe everyone remaining has answered
    }

    /** Leave the room (if any) and drop the connection. */
    function leave() {
      if (conn && session) conn.send({ t: "leave" });
      endSession();
    }

    function endSession() {
      if (conn) conn.close();
      conn = null;
      session = null;
      target = null;
      if (game) clearTimeout(game.deadline);
      game = null;
      lobby = emptyLobby();
      forgetSession();
      clearHash();
      hideGameExtras();
      ui.banner.classList.add("hidden");
    }

    function backToMenu() {
      leave();
      view = null;
      api.showMenu();
    }

    /** HUD "Quit" during a game. */
    function quit() {
      if (!confirm(session && session.host ? t("mp.leaveConfirmHost") : t("mp.leaveConfirm"))) return;
      backToMenu();
    }

    // ------------------------------------------------------------ game messages
    function hostSend(data, to) {
      conn.send(to ? { t: "relay", to, data } : { t: "relay", data });
      if (!to) onRelay(session.id, data);
    }

    function onRelay(from, data) {
      if (!session || !data || typeof data !== "object") return;
      if (data.t === "guess") {
        if (session.host) hostReceiveGuess(from, data);
        return;
      }
      // Everything else directs the game, so it must come from the host.
      const h = hostPlayer();
      if (from !== session.id && (!h || from !== h.id)) return;
      if (from === session.id && !session.host) return;
      switch (data.t) {
        case "start": return onStart(data);
        case "round": return onRound(data.n);
        case "answered": return onAnswered(data);
        case "result": return onResult(data);
        case "end": return showFinal();
        case "lobby":
          game = null;
          return showLobby();
        case "sync": return session.host ? undefined : onSync(data);
        default:
      }
    }

    /** Validate and set up a game from a start (or sync) message. Returns false if invalid. */
    function onStart(d) {
      const cfg = d.cfg || {};
      const g = GAMES.includes(cfg.game) ? cfg.game : "cities";
      const cities = Array.isArray(d.cities) ? d.cities : [];
      if (!cities.length || cities.length > MAX_ROUNDS) return false;
      if (cities.some((i) => !Number.isInteger(i) || i < 0 || i >= targetList(g).length)) return false;
      const roster = (Array.isArray(d.roster) ? d.roster : []).slice(0, MAX_PLAYERS).map((p) => ({
        id: String(p.id),
        name: String(p.name).slice(0, 40),
        color: ((Number(p.color) | 0) % COLORS.length + COLORS.length) % COLORS.length,
      }));
      if (!roster.length) return false;
      if (game) clearTimeout(game.deadline);
      game = {
        cities,
        cfg: { game: g, timer: TIMERS.includes(cfg.timer) ? cfg.timer : 30, showCountry: g === "cities" && !!cfg.showCountry },
        roster,
        n: -1,
        phase: "start",
        results: [],
        answered: new Set(),
        myGuess: null,
        // host only
        guesses: {},
        open: false,
        deadline: 0,
      };
      return true;
    }

    function onRound(n) {
      if (!game || !Number.isInteger(n) || n < 0 || n >= game.cities.length) return;
      game.n = n;
      game.phase = "countdown";
      game.answered = new Set();
      game.myGuess = null;
      if (session.host) {
        game.guesses = {};
        game.open = true;
        clearTimeout(game.deadline);
        if (game.cfg.timer) game.deadline = setTimeout(hostFinishRound, (COUNTDOWN_S + game.cfg.timer) * 1000 + LATE_MS);
      }
      view = "game";
      // Clean map behind the countdown.
      hideGameExtras();
      el.setup.classList.add("hidden");
      el.hud.classList.add("hidden");
      el.actionBar.classList.add("hidden");
      overlay.guess = overlay.actual = overlay.region = null;
      overlay.pins = [];
      api.drawOverlay();
      api.resetZoom();
      runCountdown(startGuessing);
    }

    function runCountdown(done) {
      clearCountdown();
      let left = COUNTDOWN_S;
      ui.countdown.classList.remove("hidden");
      const step = () => {
        if (left === 0) {
          ui.countdown.classList.add("hidden");
          done();
          return;
        }
        ui.countdownNum.textContent = String(left);
        ui.countdownNum.classList.remove("pop");
        void ui.countdownNum.offsetWidth; // restart the animation
        ui.countdownNum.classList.add("pop");
        left--;
        countdownTimer = setTimeout(step, 1000);
      };
      step();
    }

    function clearCountdown() {
      clearTimeout(countdownTimer);
      ui.countdown.classList.add("hidden");
    }

    function startGuessing() {
      game.phase = "guessing";
      view = "game";
      api.playRound(targetOf(game.n), game.cfg, `${game.n + 1} / ${game.cities.length}`, fmt(totalsThrough(game.n - 1)[session.id] || 0));
      ui.next.classList.add("hidden");
      ui.endRound.classList.toggle("hidden", !(session.host && !game.cfg.timer));
      renderTicks();
    }

    /** Called by app.js when this player confirmed a pin (or ran out of time). */
    function onSubmit(guess, seconds) {
      if (!game || game.phase !== "guessing") return;
      game.phase = "waiting";
      const g = validCoord(guess) ? [round6(guess[0]), round6(guess[1])] : null;
      game.myGuess = { t: "guess", n: game.n, g, s: Math.round(seconds * 100) / 100 };
      showWaiting();
      if (session.host) hostReceiveGuess(session.id, game.myGuess);
      else conn.send({ t: "relay", data: game.myGuess });
    }

    function showWaiting() {
      el.hint.textContent = t("mp.waitOthers");
      el.hint.classList.remove("hidden");
      renderTicks();
    }

    function onAnswered(d) {
      if (!game || d.n !== game.n || !Array.isArray(d.ids)) return;
      game.answered = new Set(d.ids.map(String));
      renderTicks();
    }

    function renderTicks() {
      const show = game && view === "game" && ["guessing", "waiting"].includes(game.phase);
      ui.ticks.classList.toggle("hidden", !show);
      if (!show) return;
      ui.ticks.replaceChildren(...game.roster.map((p) => {
        const s = document.createElement("span");
        const done = game.answered.has(p.id);
        s.className = `tick${done ? " done" : ""}${isConnected(p.id) ? "" : " offline"}`;
        s.title = p.name;
        s.appendChild(dot(colorOf(p)));
        const label = document.createElement("span");
        label.className = "tick-name";
        label.textContent = p.name;
        s.appendChild(label);
        if (done) {
          const check = document.createElement("span");
          check.className = "tick-check";
          check.textContent = "✓";
          s.appendChild(check);
        }
        return s;
      }));
    }

    // ------------------------------------------------------------ host: rounds and scoring
    function hostStart() {
      if (!session || !session.host) return;
      const s = currentSettings();
      const roster = lobby.players.filter((p) => p.connected).map(({ id, name, color }) => ({ id, name, color }));
      if (roster.length < MIN_PLAYERS) return;
      const pool = [];
      if (s.game === "countries") COUNTRIES.forEach((c, i) => pool.push(i));
      else CITIES.forEach((c, i) => { if (POOLS[s.pool].filter(c)) pool.push(i); });
      const cities = api.shuffle(pool).slice(0, s.rounds);
      conn.send({ t: "lock", started: true });
      hostSend({ t: "start", cities, cfg: { game: s.game, timer: s.timer, showCountry: s.game === "cities" && s.showCountry }, roster });
      hostSend({ t: "round", n: 0 });
    }

    function hostReceiveGuess(from, d) {
      if (!game || !game.open || d.n !== game.n) return;
      if (!game.roster.some((p) => p.id === from) || game.guesses[from]) return;
      const limit = game.cfg.timer || 3600;
      const s = Number(d.s);
      game.guesses[from] = { g: validCoord(d.g) ? d.g : null, s: Number.isFinite(s) ? Math.max(0, Math.min(limit, s)) : limit };
      hostSend({ t: "answered", n: game.n, ids: Object.keys(game.guesses) });
      maybeFinishRound();
    }

    /** End the round once every connected player has answered. */
    function maybeFinishRound() {
      if (!game || !game.open) return;
      const waiting = game.roster.some((p) => !game.guesses[p.id] && (p.id === session.id || isConnected(p.id)));
      if (!waiting) hostFinishRound();
    }

    function hostFinishRound() {
      if (!game || !game.open) return;
      game.open = false;
      clearTimeout(game.deadline);
      const target = targetOf(game.n);
      const rows = {};
      for (const p of game.roster) {
        const a = game.guesses[p.id];
        if (a && a.g) {
          const { km } = api.measure(target, a.g, game.cfg.game);
          const points = Math.round(scoring.pointsFor(km) * scoring.timeFactor(a.s, game.cfg.timer));
          rows[p.id] = { g: a.g, km: Math.round(km * 10) / 10, s: a.s, p: points };
        } else {
          rows[p.id] = { g: null, km: null, s: a ? a.s : null, p: 0 };
        }
      }
      hostSend({ t: "result", n: game.n, rows });
    }

    function hostNext() {
      if (!session || !session.host || !game || game.phase !== "result") return;
      if (game.n + 1 < game.cities.length) {
        hostSend({ t: "round", n: game.n + 1 });
      } else {
        conn.send({ t: "lock", started: false }); // new players may join for a rematch
        hostSend({ t: "end" });
      }
    }

    /** Send the whole game to one player (after a reconnect), or to everyone. */
    function sendSync(to) {
      if (!game || !session || !session.host) return;
      const phase = game.open ? "guessing" : game.phase === "final" ? "final" : game.results[game.n] ? "result" : "guessing";
      conn.send({
        t: "relay",
        ...(to ? { to } : {}),
        data: {
          t: "sync", cities: game.cities, cfg: game.cfg, roster: game.roster, n: game.n, phase,
          results: game.results, answered: Object.keys(game.guesses),
        },
      });
    }

    // ------------------------------------------------------------ results
    function cleanRows(rows) {
      const out = {};
      for (const p of game.roster) {
        const r = (rows && rows[p.id]) || {};
        const num = (x) => (Number.isFinite(x) ? x : null);
        out[p.id] = { g: validCoord(r.g) ? r.g : null, km: num(r.km), s: num(r.s), p: Math.max(0, Math.min(scoring.RULES.MAX_POINTS, num(r.p) || 0)) };
      }
      return out;
    }

    function onResult(d) {
      if (!game || d.n !== game.n || !d.rows || typeof d.rows !== "object") return;
      game.results[d.n] = cleanRows(d.rows);
      showRoundResult();
    }

    /** Totals per player after round n (inclusive). */
    function totalsThrough(n) {
      const totals = {};
      for (const p of game.roster) totals[p.id] = 0;
      for (let i = 0; i <= n; i++) {
        const rows = game.results[i];
        if (rows) for (const p of game.roster) totals[p.id] += rows[p.id] ? rows[p.id].p : 0;
      }
      return totals;
    }

    /** Rank per player (1 = best; ties share a rank). */
    function ranks(totals) {
      const r = {};
      for (const p of game.roster) r[p.id] = 1 + game.roster.filter((q) => totals[q.id] > totals[p.id]).length;
      return r;
    }

    const byRank = (totals) => game.roster.slice().sort((a, b) => totals[b.id] - totals[a.id]);

    function showRoundResult() {
      clearCountdown();
      game.phase = "result";
      view = "game";
      api.stopRound();
      el.setup.classList.add("hidden");
      el.hud.classList.remove("hidden");
      el.actionBar.classList.remove("hidden");
      ui.ticks.classList.add("hidden");
      ui.endRound.classList.add("hidden");

      const rows = game.results[game.n];
      const pins = game.roster.filter((p) => rows[p.id].g).map((p) => ({ guess: rows[p.id].g, color: colorOf(p) }));
      api.showAnswer(targetOf(game.n), game.cfg.game, null, pins);

      // This player's own result, as in single-player.
      const me = rows[session.id] || { g: null, p: 0 };
      if (!me.g) el.resultDistance.textContent = t("game.noGuess");
      else if (me.km === 0 && countriesGame()) el.resultDistance.textContent = t("game.inside");
      else if (me.km >= scoring.RULES.CUTOFF_KM) el.resultDistance.textContent = t("game.tooFar", { km: formatKm(me.km) });
      else el.resultDistance.textContent = t("game.away", { km: formatKm(me.km) });
      el.resultTime.textContent = me.g && me.s != null ? `${fmt1(me.s)} s` : "";
      el.resultPoints.textContent = `+${fmt(me.p)}`;
      el.resultPoints.classList.toggle("zero", me.p === 0);
      el.result.classList.remove("hidden");
      el.scoreLabel.textContent = fmt(totalsThrough(game.n)[session.id] || 0);

      const last = game.n + 1 >= game.cities.length;
      if (session.host) {
        el.hint.classList.add("hidden");
        ui.next.textContent = last ? t("game.results") : t(countriesGame() ? "game.nextCountry" : "game.next");
        ui.next.classList.remove("hidden");
        ui.next.focus();
      } else {
        ui.next.classList.add("hidden");
        el.hint.textContent = t("mp.waitHost", { name: hostName() });
        el.hint.classList.remove("hidden");
      }
      renderBoard();
    }

    function renderBoard() {
      const n = game.n;
      const rows = game.results[n];
      if (!rows) return;
      const totals = totalsThrough(n);
      const now = ranks(totals);
      const before = n > 0 ? ranks(totalsThrough(n - 1)) : null;
      const best = Math.max(...game.roster.map((p) => rows[p.id].p));
      ui.boardTitle.textContent = t("mp.roundTitle", { n: n + 1, total: game.cities.length, city: targetName(targetOf(n), game.cfg.game) });

      ui.boardRows.replaceChildren(...byRank(totals).map((p) => {
        const r = rows[p.id];
        const tr = document.createElement("tr");
        if (best > 0 && r.p === best) tr.classList.add("best");
        if (p.id === session.id) tr.classList.add("me");
        if (!isConnected(p.id)) tr.classList.add("offline");
        const td = (text, cls) => {
          const c = document.createElement("td");
          if (cls) c.className = cls;
          c.textContent = text;
          tr.appendChild(c);
          return c;
        };
        const rankCell = td(String(now[p.id]));
        if (before && before[p.id] !== now[p.id]) {
          const up = now[p.id] < before[p.id];
          const arrow = document.createElement("span");
          arrow.className = up ? "rank-up" : "rank-down";
          arrow.textContent = up ? " ▲" : " ▼";
          rankCell.appendChild(arrow);
        }
        const name = td("");
        name.appendChild(dot(colorOf(p)));
        name.appendChild(document.createTextNode(p.name));
        td(r.km == null ? "—" : formatKm(r.km), "num opt");
        td(r.g && r.s != null ? `${fmt1(r.s)} s` : "—", "num opt");
        td(`+${fmt(r.p)}`, r.p === 0 ? "num zero" : "num");
        td(fmt(totals[p.id]), "num strong");
        return tr;
      }));
      ui.board.classList.remove("hidden");
    }

    // ------------------------------------------------------------ end of game
    function showFinal() {
      if (!game) return;
      clearCountdown();
      clearTimeout(game.deadline);
      game.open = false;
      game.phase = "final";
      view = "final";
      api.stopRound();
      el.hud.classList.add("hidden");
      el.actionBar.classList.add("hidden");
      ui.board.classList.add("hidden");
      overlay.guess = overlay.actual = overlay.region = null;
      overlay.pins = [];
      api.drawOverlay();
      api.resetZoom();

      const lastRound = game.cities.length - 1;
      const totals = totalsThrough(lastRound);
      const rank = ranks(totals);
      ui.podium.replaceChildren(...byRank(totals).map((p) => {
        const li = document.createElement("li");
        li.className = `podium-place place-${rank[p.id]}${p.id === session.id ? " me" : ""}`;
        const medal = document.createElement("span");
        medal.className = "medal";
        medal.textContent = MEDALS[rank[p.id] - 1] || `${rank[p.id]}.`;
        li.appendChild(medal);
        li.appendChild(dot(colorOf(p)));
        const name = document.createElement("span");
        name.className = "podium-name";
        name.textContent = p.name;
        li.appendChild(name);
        const score = document.createElement("span");
        score.className = "podium-score";
        score.textContent = fmt(totals[p.id]);
        li.appendChild(score);
        return li;
      }));

      // Per-round table with a column per player.
      const th = (content, cls) => {
        const c = document.createElement("th");
        if (cls) c.className = cls;
        if (typeof content === "string") c.textContent = content;
        else c.append(...content);
        return c;
      };
      ui.finalHead.replaceChildren(
        th("#"),
        th(t(countriesGame() ? "end.country" : "end.city")),
        ...game.roster.map((p) => th([dot(colorOf(p)), document.createTextNode(p.name)], "num")),
      );
      const bodyRows = game.cities.map((_, i) => {
        const tr = document.createElement("tr");
        const rows = game.results[i] || {};
        const best = Math.max(0, ...game.roster.map((p) => (rows[p.id] ? rows[p.id].p : 0)));
        const td = (text, cls) => {
          const c = document.createElement("td");
          if (cls) c.className = cls;
          c.textContent = text;
          tr.appendChild(c);
          return c;
        };
        td(String(i + 1));
        const item = targetOf(i);
        const name = td(`${targetName(item, game.cfg.game)} `);
        if (!countriesGame()) {
          const sub = document.createElement("span");
          sub.className = "country-sub";
          sub.textContent = countryName(item);
          name.appendChild(sub);
        }
        for (const p of game.roster) {
          const pts = rows[p.id] ? rows[p.id].p : 0;
          td(fmt(pts), `num${pts === 0 ? " zero" : ""}${best > 0 && pts === best ? " strong" : ""}`);
        }
        return tr;
      });
      const total = document.createElement("tr");
      total.className = "total-row";
      const label = document.createElement("td");
      label.colSpan = 2;
      label.textContent = t("mp.total");
      total.appendChild(label);
      for (const p of game.roster) {
        const c = document.createElement("td");
        c.className = "num strong";
        c.textContent = fmt(totals[p.id]);
        total.appendChild(c);
      }
      ui.finalRows.replaceChildren(...bodyRows, total);

      renderFinalButtons();
      ui.final.classList.remove("hidden");
      (session.host ? ui.rematch : ui.finalMenu).focus();
    }

    function renderFinalButtons() {
      const isHost = !!(session && session.host);
      ui.rematch.classList.toggle("hidden", !isHost);
      ui.toLobby.classList.toggle("hidden", !isHost);
      ui.rematch.disabled = lobby.players.filter((p) => p.connected).length < MIN_PLAYERS;
      ui.finalNote.textContent = isHost ? t("mp.finalNoteHost") : t("mp.finalNoteGuest", { name: hostName() });
    }

    // ------------------------------------------------------------ reconnect sync (guests)
    function onSync(d) {
      const sameGame = game && d.cfg && d.cfg.game === game.cfg.game
        && Array.isArray(d.cities) && d.cities.length === game.cities.length
        && d.cities.every((c, i) => c === game.cities[i]);
      if (!sameGame && !onStart(d)) return;
      game.results = (Array.isArray(d.results) ? d.results : []).slice(0, game.cities.length).map((r) => (r ? cleanRows(r) : undefined));
      const n = Number.isInteger(d.n) ? Math.max(0, Math.min(game.cities.length - 1, d.n)) : 0;
      const sameRound = sameGame && game.n === n;
      game.n = n;
      game.answered = new Set((Array.isArray(d.answered) ? d.answered : []).map(String));

      if (d.phase === "final") return showFinal();
      if (d.phase === "result" && game.results[n]) return showRoundResult();

      // The round is still running.
      if (sameRound && ["countdown", "guessing"].includes(game.phase)) return renderTicks();
      if (sameRound && game.phase === "waiting") {
        // Our guess may have been lost while the connection was down.
        if (game.myGuess && !game.answered.has(session.id)) conn.send({ t: "relay", data: game.myGuess });
        return renderTicks();
      }
      // A fresh page (reload): straight into the round, without a countdown.
      game.myGuess = null;
      startGuessing();
      if (game.answered.has(session.id)) {
        game.phase = "waiting";
        api.stopRound();
        showWaiting();
      }
    }

    // ------------------------------------------------------------ events
    ui.nameForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = ui.nameInput.value.trim().slice(0, 16);
      if (!name) return;
      store.mpName = name;
      saveStore();
      const next = afterName;
      afterName = null;
      if (next) next();
    });
    ui.nameBack.addEventListener("click", () => {
      afterName = null;
      if (session) showLobby();
      else backToMenu();
    });
    ui.rename.addEventListener("click", () => askName(() => {
      if (conn) conn.send({ t: "name", name: store.mpName });
      showLobby();
    }));
    ui.leave.addEventListener("click", backToMenu);
    ui.msgBack.addEventListener("click", backToMenu);
    ui.finalMenu.addEventListener("click", backToMenu);
    ui.start.addEventListener("click", hostStart);
    ui.rematch.addEventListener("click", hostStart);
    ui.toLobby.addEventListener("click", () => session && session.host && hostSend({ t: "lobby" }));
    ui.next.addEventListener("click", hostNext);
    ui.endRound.addEventListener("click", hostFinishRound);
    ui.link.addEventListener("focus", () => ui.link.select());
    ui.share.addEventListener("click", () => {
      if (!session) return;
      api.shareUrl({
        url: inviteUrl(), text: t("mp.shareText", { code: session.room }),
        input: ui.link, status: ui.shareStatus, copied: t("mp.copied"), manual: t("mp.copyManually"),
      });
    });
    document.querySelectorAll(".segmented[data-mp-setting]").forEach((group) => {
      group.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const key = group.dataset.mpSetting;
        updateSettings({ ...currentSettings(), [key]: key === "pool" || key === "game" ? b.dataset.value : Number(b.dataset.value) });
      });
    });
    ui.showCountry.addEventListener("change", () => updateSettings({ ...currentSettings(), showCountry: ui.showCountry.checked }));
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
      if (view === "game" && game && game.phase === "result" && session && session.host) {
        e.preventDefault();
        hostNext();
      }
    });

    return { host, join, leave, quit, onSubmit };
  }

  window.CityFinderMultiplayer = { init, COLORS };
})();
