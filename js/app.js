(function () {
  "use strict";

  const { distanceKm, pointsFor, timeFactor, RULES } = window.CityFinderScoring;
  const i18n = window.CityFinderI18n;
  const t = i18n.t;
  const CITIES = window.CITYFINDER_CITIES;
  const WORLD = window.CITYFINDER_WORLD;

  // Light political-map palette; neighbouring countries get different colours.
  const PALETTE = ["#f6d8b0", "#cfe8b4", "#f6c9cb", "#cbdaf2", "#faeaa6", "#dccbee", "#c3e6e1"];

  const POOLS = {
    capitals: { label: "pool.capitals", filter: (c) => c.cap === 1 },
    large: { label: "pool.large", filter: (c) => c.pop >= 2_000_000 },
    mixed: { label: "pool.mixed", filter: () => true },
  };

  // Countries mode: every country of the city data that has a shape on the map
  // (names from the city data, so they are localised like the cities). The map
  // data spells some names differently. Order follows CITIES, so challenge
  // links can refer to countries by index.
  const MAP_NAME = {
    "United States": "United States of America", "DR Congo": "Dem. Rep. Congo", "Ivory Coast": "Côte d'Ivoire",
    "Dominican Republic": "Dominican Rep.", "Central African Republic": "Central African Rep.",
    "Bosnia and Herzegovina": "Bosnia and Herz.", "North Macedonia": "Macedonia", "Guinea Bissau": "Guinea-Bissau",
    "East Timor": "Timor-Leste", "The Bahamas": "Bahamas", "Equatorial Guinea": "Eq. Guinea", "Cape Verde": "Cabo Verde",
    "São Tomé and Príncipe": "São Tomé and Principe", "Solomon Islands": "Solomon Is.",
    "Saint Vincent and the Grenadines": "St. Vin. and Gren.", "The Gambia": "Gambia",
    "Antigua and Barbuda": "Antigua and Barb.", "Marshall Islands": "Marshall Is.", "Saint Kitts and Nevis": "St. Kitts and Nevis",
  };

  // Localised city / country names (data carries English n/c and German nd/cd).
  const cityName = (c) => (i18n.getLanguage() === "de" ? c.nd : c.n) || c.n;
  const countryName = (c) => (i18n.getLanguage() === "de" ? c.cd : c.c) || c.c;
  const fmt = (n) => i18n.formatNumber(n);
  const fmt1 = (n) => i18n.formatNumber(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // ---------------------------------------------------------------- storage
  const STORAGE_KEY = "cityfinder.v1";
  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return {}; }
  }
  function saveStore() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch { /* ignore */ }
  }
  const store = loadStore();
  store.best = store.best || {};
  const settings = Object.assign({ game: "cities", pool: "mixed", rounds: 10, timer: 30, showCountry: true }, store.settings);
  // Language: an explicit choice (settings.lang) wins, otherwise follow the browser.
  const currentLang = () => settings.lang || i18n.detectLanguage();
  // "v2": scoring includes the time penalty, so older best scores aren't comparable.
  const bestKey = () => settings.game === "countries"
    ? `v2|countries|${settings.rounds}|${settings.timer}`
    : `v2|${settings.pool}|${settings.rounds}|${settings.timer}|${settings.showCountry ? "hint" : "nohint"}`;

  // ---------------------------------------------------------------- dom
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $("hud"), actionBar: $("action-bar"), setup: $("setup"), summary: $("summary"),
    targetName: $("target-name"), targetCountry: $("target-country"),
    prompt: document.querySelector(".prompt-card"),
    promptLabel: document.querySelector(".prompt-label"),
    resultTime: $("result-time"),
    timer: $("timer"), timerFill: $("timer-fill"),
    roundLabel: $("round-label"), scoreLabel: $("score-label"),
    hint: $("hint"), result: $("result"), resultDistance: $("result-distance"), resultPoints: $("result-points"),
    confirmBtn: $("confirm-btn"), nextBtn: $("next-btn"),
    mainMenu: $("main-menu"), optionsMenu: $("options-menu"), settingsSummary: $("settings-summary"),
    optionsBtn: $("options-btn"), optionsBack: $("options-back"), optionsDone: $("options-done"),
    startBtn: $("start-btn"), quitBtn: $("quit-btn"), againBtn: $("again-btn"), menuBtn: $("menu-btn"),
    showCountry: $("show-country"), showCountryToggle: $("show-country-toggle"), poolField: $("pool-field"),
    modeNote: $("mode-note"), targetCol: $("target-col"), poolNote: $("pool-note"), bestLabel: $("best-label"),
    challengeCard: $("challenge-card"), challengeDesc: $("challenge-desc"),
    challengePlay: $("challenge-play"), challengeDismiss: $("challenge-dismiss"),
    shareBtn: $("share-btn"), shareBox: $("share-box"), shareLink: $("share-link"), shareStatus: $("share-status"),
    friendCol: $("friend-col"),
    summaryScore: $("summary-score"), summaryMax: $("summary-max"), summaryBest: $("summary-best"), summaryRows: $("summary-rows"),
  };

  // ---------------------------------------------------------------- map
  const svg = d3.select("#map");
  const zoomLayer = svg.append("g");
  const gBase = zoomLayer.append("g");
  const gOverlay = zoomLayer.append("g");

  const sphere = { type: "Sphere" };
  const projection = d3.geoNaturalEarth1();
  const geoPath = d3.geoPath(projection);

  const countries = topojson.feature(WORLD, WORLD.objects.countries).features;
  const COUNTRIES = (() => {
    const byMapName = new Map(countries.map((f) => [f.properties.name, f]));
    const seen = new Set();
    const list = [];
    for (const city of CITIES) {
      if (seen.has(city.c)) continue;
      seen.add(city.c);
      const feature = byMapName.get(MAP_NAME[city.c] || city.c);
      if (feature) list.push({ c: city.c, cd: city.cd, feature });
    }
    return list;
  })();
  const colorIndex = assignColors(topojson.neighbors(WORLD.objects.countries.geometries));

  const sphereEl = gBase.append("path").attr("class", "sphere").datum(sphere);
  const graticuleEl = gBase.append("path").attr("class", "graticule").datum(d3.geoGraticule10());
  const countryEls = gBase.append("g")
    .selectAll("path")
    .data(countries)
    .join("path")
    .attr("class", "country")
    .attr("fill", (d, i) => PALETTE[colorIndex[i]]);

  let width = 0;
  let height = 0;
  let zoomK = 1;

  const zoom = d3.zoom()
    .scaleExtent([1, 80])
    .clickDistance(5)
    .on("start", (e) => { if (e.sourceEvent && e.sourceEvent.type === "mousedown") svg.classed("panning", true); })
    .on("zoom", (e) => {
      zoomLayer.attr("transform", e.transform);
      if (e.transform.k !== zoomK) { zoomK = e.transform.k; scaleOverlay(); }
    })
    .on("end", () => svg.classed("panning", false));
  svg.call(zoom).on("dblclick.zoom", null);

  /** Greedy graph colouring so neighbouring countries differ. */
  function assignColors(neighbors) {
    const P = PALETTE.length;
    const colors = new Array(neighbors.length).fill(-1);
    const order = d3.range(neighbors.length).sort((a, b) => neighbors[b].length - neighbors[a].length);
    for (const i of order) {
      const used = new Set(neighbors[i].map((j) => colors[j]));
      let pick = i % P;
      for (let t = 0; t < P; t++) {
        const cand = (i + t) % P;
        if (!used.has(cand)) { pick = cand; break; }
      }
      colors[i] = pick;
    }
    return colors;
  }

  function layout() {
    const rect = svg.node().getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    const pad = 10;
    projection.fitExtent([[pad, pad], [width - pad, height - pad]], sphere);
    sphereEl.attr("d", geoPath);
    graticuleEl.attr("d", geoPath);
    countryEls.attr("d", geoPath);
    zoom.extent([[0, 0], [width, height]]).translateExtent([[0, 0], [width, height]]);
    drawOverlay();
  }

  // Overlay: guess marker, actual marker, connecting great-circle line.
  // pins: other guesses in their own colour ([{ guess, color, to }], multiplayer
  // results); "to" is where the pin's line ends (the city, or the nearest border).
  // region: the country to outline (Countries mode results).
  const overlay = { guess: null, actual: null, label: "", pins: [], region: null };

  function drawOverlay() {
    gOverlay.selectAll("*").remove();
    if (overlay.region) gOverlay.append("path").attr("class", "target-country").datum(overlay.region).attr("d", geoPath);
    for (const pin of overlay.pins) {
      if (!pin.to) continue; // no answer shown yet, or a guess inside the country
      gOverlay.append("path")
        .attr("class", "guess-line pin-line")
        .style("stroke", pin.color)
        .datum({ type: "LineString", coordinates: [pin.guess, pin.to] })
        .attr("d", geoPath);
    }
    for (const pin of overlay.pins) {
      const p = projection(pin.guess);
      gOverlay.append("circle").attr("class", "marker pin").style("fill", pin.color).datum(p).attr("cx", p[0]).attr("cy", p[1]);
    }
    if (overlay.guess && overlay.actual) {
      gOverlay.append("path")
        .attr("class", "guess-line")
        .datum({ type: "LineString", coordinates: [overlay.guess, overlay.actual] })
        .attr("d", geoPath);
    }
    if (overlay.actual) {
      const p = projection(overlay.actual);
      gOverlay.append("circle").attr("class", "marker-ring").datum(p).attr("cx", p[0]).attr("cy", p[1]);
      gOverlay.append("circle").attr("class", "marker actual").datum(p).attr("cx", p[0]).attr("cy", p[1]);
      gOverlay.append("text").attr("class", "city-label").datum(p).text(overlay.label);
    }
    if (overlay.guess) {
      const p = projection(overlay.guess);
      gOverlay.append("circle").attr("class", "marker guess").datum(p).attr("cx", p[0]).attr("cy", p[1]);
    }
    scaleOverlay();
  }

  /** Keep markers and labels a constant on-screen size regardless of zoom. */
  function scaleOverlay() {
    const k = zoomK;
    gOverlay.selectAll(".marker").attr("r", 6.5 / k);
    gOverlay.selectAll(".marker-ring").attr("r", 13 / k);
    gOverlay.selectAll(".city-label")
      .attr("x", (p) => p[0] + 16 / k)
      .attr("y", (p) => p[1] + 5 / k)
      .attr("font-size", 15 / k)
      .style("stroke-width", 3.5 / k);
  }

  function resetZoom(animate = true) {
    const target = animate ? svg.transition().duration(600) : svg;
    target.call(zoom.transform, d3.zoomIdentity);
  }

  function zoomToPoints(points, extraXY = []) {
    const xy = points.map((p) => projection(p)).concat(extraXY);
    const [x0, x1] = d3.extent(xy, (d) => d[0]);
    const [y0, y1] = d3.extent(xy, (d) => d[1]);
    const dx = Math.max(x1 - x0, 160);
    const dy = Math.max(y1 - y0, 160);
    const k = Math.max(1, Math.min(10, 0.55 / Math.max(dx / width, dy / height)));
    const t = d3.zoomIdentity
      .translate(width / 2, height / 2)
      .scale(k)
      .translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    svg.transition().duration(900).call(zoom.transform, t);
  }

  /** Place (or move) the guess pin at the event's map position. Returns true on success. */
  function placeGuess(event) {
    if (state.phase !== "guessing") return false;
    const [x, y] = d3.pointer(event, zoomLayer.node());
    const p = projection.invert([x, y]);
    if (!p || !isFinite(p[0]) || !isFinite(p[1])) return false;
    const back = projection(p);
    if (!back || Math.hypot(back[0] - x, back[1] - y) > 1) return false; // clicked outside the globe
    overlay.guess = p;
    drawOverlay();
    el.confirmBtn.disabled = false;
    el.hint.textContent = t("game.hintMove");
    return true;
  }

  // Ignore map clicks for a moment after the result appears, so the tail of a
  // double/triple click doesn't skip straight past the result.
  const RESULT_CLICK_DELAY_MS = 500;

  svg.on("click", (event) => {
    if (state.phase === "guessing") {
      // event.detail is the browser's click count: 2 = second click of a double-click,
      // which places the pin there and locks in the answer immediately.
      if (placeGuess(event) && event.detail >= 2) submitGuess(false);
    } else if (state.phase === "result") {
      // Any click on the map (not a drag) continues to the next city.
      if (performance.now() - state.resultShownAt > RESULT_CLICK_DELAY_MS) nextRound();
    }
  });
  svg.on("dblclick", (event) => event.preventDefault());

  $("zoom-in").addEventListener("click", () => svg.transition().duration(300).call(zoom.scaleBy, 2));
  $("zoom-out").addEventListener("click", () => svg.transition().duration(300).call(zoom.scaleBy, 0.5));
  $("zoom-reset").addEventListener("click", () => resetZoom());

  // ---------------------------------------------------------------- game
  // cfg: the timer / hint of the running game (own settings, or a challenge's).
  // challenge: the decoded link being played, or null for a normal game.
  // mode: "single", or "multi" while js/multiplayer.js runs the rounds.
  const state = { phase: "setup", rounds: [], index: 0, score: 0, timerEnd: 0, raf: 0, cfg: null, challenge: null, mode: "single" };
  let multiplayer = null; // controller from js/multiplayer.js, set at startup

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // A round's target is a city, or in Countries mode (cfg.game) an entry of COUNTRIES.
  const countryMode = () => !!state.cfg && state.cfg.game === "countries";
  const targetName = (item, game = state.cfg && state.cfg.game) => (game === "countries" ? countryName(item) : cityName(item));

  /** Border points of a country, at most ~25 km apart, for the distance to it (cached). */
  const borderCache = new Map();
  function borderPoints(feature) {
    if (borderCache.has(feature)) return borderCache.get(feature);
    const pts = [];
    const polys = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const poly of polys) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length - 1; i++) {
          const a = ring[i];
          const b = ring[i + 1];
          const steps = Math.max(1, Math.ceil(distanceKm(a, b) / 25));
          const interp = d3.geoInterpolate(a, b);
          for (let s = 0; s < steps; s++) pts.push(s ? interp(s / steps) : a);
        }
      }
    }
    borderCache.set(feature, pts);
    return pts;
  }

  /** km from the guess to the target, and the point to mark as the answer. */
  function measure(item, guess, game = state.cfg.game) {
    if (game !== "countries") {
      const actual = [item.lon, item.lat];
      return { actual, km: guess ? distanceKm(guess, actual) : null };
    }
    if (!guess) return { actual: null, km: null };
    if (d3.geoContains(item.feature, guess)) return { actual: null, km: 0 };
    let best = null;
    let km = Infinity;
    for (const p of borderPoints(item.feature)) {
      const d = distanceKm(guess, p);
      if (d < km) { km = d; best = p; }
    }
    return { actual: best, km };
  }

  /** Show the answer: the city, or the outlined country; zoom to it and the guesses. */
  function showAnswer(item, game, guess, pins = []) {
    const countries = game === "countries";
    overlay.guess = guess;
    overlay.actual = countries ? measure(item, guess, game).actual : [item.lon, item.lat];
    overlay.label = countries ? "" : cityName(item);
    overlay.region = countries ? item.feature : null;
    overlay.pins = pins.map((p) => ({ ...p, to: countries ? measure(item, p.guess, game).actual : overlay.actual }));
    drawOverlay();
    const guesses = [guess, ...pins.map((p) => p.guess)].filter(Boolean);
    if (countries) {
      const [[x0, y0], [x1, y1]] = geoPath.bounds(item.feature);
      zoomToPoints(guesses, [[x0, y0], [x1, y1]]);
    } else {
      zoomToPoints([...guesses, overlay.actual]);
    }
  }

  function startGame() {
    const countriesGame = settings.game === "countries";
    const pool = countriesGame ? COUNTRIES : CITIES.filter(POOLS[settings.pool].filter);
    const cfg = { game: settings.game, timer: settings.timer, showCountry: !countriesGame && settings.showCountry };
    beginGame(shuffle(pool).slice(0, settings.rounds), cfg, null);
  }

  function startChallenge() {
    const ch = pendingChallenge;
    if (!ch) return;
    clearChallenge();
    beginGame(ch.cities, { game: ch.game, timer: ch.timer, showCountry: ch.showCountry }, ch);
  }

  function beginGame(cities, cfg, challenge) {
    state.mode = "single";
    state.cfg = cfg;
    state.challenge = challenge;
    state.rounds = cities.map((city) => ({ city, guess: null, km: null, points: 0 }));
    state.index = 0;
    state.score = 0;
    showGameUI();
    startRound();
  }

  function showGameUI() {
    el.setup.classList.add("hidden");
    el.summary.classList.add("hidden");
    el.hud.classList.remove("hidden");
    el.actionBar.classList.remove("hidden");
  }

  function startRound() {
    showRoundPrompt(state.rounds[state.index].city, `${state.index + 1} / ${state.rounds.length}`, fmt(state.score));
  }

  /** Show a city to find, clear the map and start the timer (state.cfg). */
  function showRoundPrompt(city, roundText, scoreText) {
    state.phase = "guessing";
    el.targetName.textContent = targetName(city);
    el.targetCountry.textContent = state.cfg.showCountry && !countryMode() ? countryName(city) : "";
    el.roundLabel.textContent = roundText;
    el.scoreLabel.textContent = scoreText;

    overlay.guess = null;
    overlay.actual = null;
    overlay.label = "";
    overlay.pins = [];
    overlay.region = null;
    drawOverlay();
    resetZoom();

    el.hint.textContent = t("game.hintStart");
    el.hint.classList.remove("hidden");
    el.result.classList.add("hidden");
    el.confirmBtn.classList.remove("hidden");
    el.confirmBtn.disabled = true;
    el.nextBtn.classList.add("hidden");

    startTimer();
  }

  function startTimer() {
    cancelAnimationFrame(state.raf);
    el.timerFill.classList.remove("warn", "danger");
    el.timer.classList.toggle("hidden", !state.cfg.timer);
    state.roundStart = performance.now();
    const total = state.cfg.timer * 1000;
    const tick = () => {
      const elapsed = performance.now() - state.roundStart;
      const grace = elapsed < RULES.GRACE_S * 1000;
      el.prompt.classList.toggle("grace", grace);
      if (state.cfg.timer) {
        const left = total - elapsed;
        const f = Math.max(0, Math.min(1, left / total));
        el.timerFill.style.transform = `scaleX(${f})`;
        el.timerFill.classList.toggle("warn", f < 0.34 && f >= 0.15);
        el.timerFill.classList.toggle("danger", f < 0.15);
        el.promptLabel.textContent = grace ? `${t("hud.find")} · ${t("hud.fullPoints")}` : `${t("hud.find")} · ${Math.max(0, Math.ceil(left / 1000))} s`;
        if (left <= 0) { submitGuess(true); return; }
      } else {
        el.promptLabel.textContent = grace ? `${t("hud.find")} · ${t("hud.fullPoints")}` : `${t("hud.find")} · ${Math.floor(elapsed / 1000)} s`;
      }
      state.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  function formatKm(km) {
    if (km < 1) return "< 1 km";
    if (km < 10) return `${fmt1(km)} km`;
    return `${fmt(Math.round(km))} km`;
  }

  function submitGuess(timedOut = false) {
    if (state.phase !== "guessing") return;
    cancelAnimationFrame(state.raf);
    if (state.mode === "multi") {
      // The host scores multiplayer rounds; just hand over the answer.
      state.phase = "waiting";
      el.prompt.classList.remove("grace");
      el.promptLabel.textContent = t("hud.find");
      el.confirmBtn.classList.add("hidden");
      const seconds = timedOut ? state.cfg.timer : (performance.now() - state.roundStart) / 1000;
      multiplayer.onSubmit(overlay.guess, seconds);
      return;
    }
    state.phase = "result";
    state.resultShownAt = performance.now();

    const round = state.rounds[state.index];
    round.guess = overlay.guess;
    round.km = measure(round.city, round.guess).km;
    round.seconds = timedOut ? state.cfg.timer : (performance.now() - state.roundStart) / 1000;
    round.basePoints = pointsFor(round.km);
    round.factor = timeFactor(round.seconds, state.cfg.timer);
    round.points = Math.round(round.basePoints * round.factor);
    state.score += round.points;
    el.prompt.classList.remove("grace");

    showAnswer(round.city, state.cfg.game, round.guess);

    if (!round.guess) {
      el.resultDistance.textContent = timedOut ? t("game.timeUp") : t("game.noGuess");
    } else if (round.km === 0 && countryMode()) {
      el.resultDistance.textContent = t("game.inside");
    } else if (round.km >= RULES.CUTOFF_KM) {
      el.resultDistance.textContent = t("game.tooFar", { km: formatKm(round.km) });
    } else {
      el.resultDistance.textContent = t("game.away", { km: formatKm(round.km) });
    }
    const penalty = round.basePoints - round.points;
    const secs = `${fmt1(round.seconds)} s`;
    if (!round.guess) el.resultTime.textContent = "";
    else if (penalty > 0) el.resultTime.textContent = t("game.timePenalty", { s: secs, points: fmt(penalty) });
    else if (round.basePoints > 0) el.resultTime.textContent = t("game.noTimePenalty", { s: secs });
    else el.resultTime.textContent = secs;
    el.promptLabel.textContent = t("hud.find");
    el.resultPoints.textContent = `+${fmt(round.points)}`;
    el.resultPoints.classList.toggle("zero", round.points === 0);
    el.scoreLabel.textContent = fmt(state.score);

    el.hint.classList.add("hidden");
    el.result.classList.remove("hidden");
    el.confirmBtn.classList.add("hidden");
    el.nextBtn.classList.remove("hidden");
    el.nextBtn.textContent = state.index + 1 < state.rounds.length ? t(countryMode() ? "game.nextCountry" : "game.next") : t("game.results");
    el.nextBtn.focus();
  }

  function nextRound() {
    if (state.phase !== "result") return;
    state.index++;
    if (state.index < state.rounds.length) startRound();
    else showSummary();
  }

  function showSummary() {
    state.phase = "summary";
    const max = state.rounds.length * RULES.MAX_POINTS;
    el.summaryScore.textContent = fmt(state.score);
    el.summaryMax.textContent = fmt(max);

    const ch = state.challenge;
    if (ch) {
      // Challenge games don't count towards best scores (their settings may differ);
      // compare against the friend instead.
      const diff = state.score - ch.score;
      el.summaryBest.textContent = diff > 0 ? t("end.youWin", { score: fmt(ch.score), diff: fmt(diff) })
        : diff < 0 ? t("end.youLose", { score: fmt(ch.score), diff: fmt(-diff) })
        : t("end.tie", { score: fmt(ch.score) });
    } else {
      const key = bestKey();
      const prev = store.best[key];
      if (prev == null || state.score > prev) {
        store.best[key] = state.score;
        saveStore();
        el.summaryBest.textContent = prev == null ? t("end.first") : t("end.newBest", { score: fmt(prev) });
      } else {
        el.summaryBest.textContent = t("end.best", { score: fmt(prev) });
      }
    }
    el.friendCol.classList.toggle("hidden", !ch);
    el.targetCol.textContent = t(countryMode() ? "end.country" : "end.city");
    el.shareBtn.textContent = ch ? t("share.buttonBack") : t("share.button");
    el.shareBox.classList.add("hidden");
    el.shareStatus.textContent = "";

    el.summaryRows.replaceChildren(...state.rounds.map((r, i) => {
      const tr = document.createElement("tr");
      const td = (text, cls) => {
        const c = document.createElement("td");
        if (cls) c.className = cls;
        c.textContent = text;
        tr.appendChild(c);
        return c;
      };
      td(String(i + 1));
      const name = td(targetName(r.city) + " ");
      if (!countryMode()) {
        const sub = document.createElement("span");
        sub.className = "country-sub";
        sub.textContent = countryName(r.city);
        name.appendChild(sub);
      }
      td(r.km == null ? "—" : formatKm(r.km), "num");
      td(r.guess ? `${fmt1(r.seconds)} s` : "—", "num");
      td(String(r.points), r.points === 0 ? "num zero" : "num");
      if (ch) {
        const fp = ch.points[i];
        const c = td(String(fp), "num friend");
        if (fp > r.points) c.classList.add("ahead");
      }
      return tr;
    }));

    el.hud.classList.add("hidden");
    el.actionBar.classList.add("hidden");
    el.summary.classList.remove("hidden");
    el.againBtn.focus();
  }

  function showMenu() {
    cancelAnimationFrame(state.raf);
    state.phase = "setup";
    state.mode = "single";
    overlay.guess = overlay.actual = overlay.region = null;
    overlay.pins = [];
    drawOverlay();
    resetZoom();
    el.hud.classList.add("hidden");
    el.actionBar.classList.add("hidden");
    el.summary.classList.add("hidden");
    el.setup.classList.remove("hidden");
    showMainMenu();
  }

  function showMainMenu() {
    el.optionsMenu.classList.add("hidden");
    document.querySelectorAll(".mp-screen").forEach((s) => s.classList.add("hidden"));
    el.mainMenu.classList.remove("hidden");
    renderSetup();
    el.startBtn.focus();
  }

  function showOptions() {
    el.mainMenu.classList.add("hidden");
    el.optionsMenu.classList.remove("hidden");
    renderSetup();
  }

  // ---------------------------------------------------------------- challenge links
  // A finished game can be shared as a link that lets a friend play the same
  // cities with the same timer and hint, and compare scores round by round.
  // Everything lives in the URL fragment, so it works on any static host:
  //   #challenge=1.<timer>.<hint 0|1>.<city indices>.<points per round>.<check>
  // Indices and points are base-36, joined with "-". <check> is a hash of the
  // cities' names, so a link made with different city data is rejected
  // instead of silently showing other cities. Countries games start with "c1"
  // instead of "1" and index into COUNTRIES (hint is always 0).
  const CHALLENGE_VERSION = "1";
  const CHALLENGE_VERSION_COUNTRIES = "c1";
  const TIMERS = [0, 15, 30, 60];
  const MAX_ROUNDS = 50;

  function checksum(cities) {
    let h = 0x811c9dc5; // FNV-1a
    const s = cities.map((c) => `${c.n}|${c.c}`).join(";");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  function encodeChallenge() {
    const cities = state.rounds.map((r) => r.city);
    const list = countryMode() ? COUNTRIES : CITIES;
    return [
      countryMode() ? CHALLENGE_VERSION_COUNTRIES : CHALLENGE_VERSION,
      state.cfg.timer,
      state.cfg.showCountry ? 1 : 0,
      cities.map((c) => list.indexOf(c).toString(36)).join("-"),
      state.rounds.map((r) => r.points.toString(36)).join("-"),
      checksum(cities),
    ].join(".");
  }

  /** Returns the decoded challenge, or null if the string is malformed or doesn't match our data. */
  function decodeChallenge(str) {
    const parts = String(str).split(".");
    if (parts.length !== 6 || (parts[0] !== CHALLENGE_VERSION && parts[0] !== CHALLENGE_VERSION_COUNTRIES)) return null;
    const game = parts[0] === CHALLENGE_VERSION_COUNTRIES ? "countries" : "cities";
    const list = game === "countries" ? COUNTRIES : CITIES;
    const [, timerStr, hintStr, idxStr, ptsStr, check] = parts;
    const timer = Number(timerStr);
    if (!TIMERS.includes(timer) || (hintStr !== "0" && hintStr !== "1")) return null;
    const b36 = (x) => (/^[0-9a-z]+$/.test(x) ? parseInt(x, 36) : NaN);
    const idx = idxStr.split("-").map(b36);
    const points = ptsStr.split("-").map(b36);
    if (!idx.length || idx.length > MAX_ROUNDS || points.length !== idx.length) return null;
    if (idx.some((i) => !(i >= 0 && i < list.length)) || new Set(idx).size !== idx.length) return null;
    if (points.some((p) => !(p >= 0 && p <= RULES.MAX_POINTS))) return null;
    const cities = idx.map((i) => list[i]);
    if (checksum(cities) !== check) return null;
    return { game, timer, showCountry: game === "cities" && hintStr === "1", cities, points, score: points.reduce((a, b) => a + b, 0) };
  }

  function challengeUrl() {
    return `${location.href.split("#")[0]}#challenge=${encodeChallenge()}`;
  }

  // The challenge from the page's URL, waiting on the main menu to be accepted.
  let pendingChallenge = null;
  let challengeInvalid = false;

  function readChallengeFromUrl() {
    const m = location.hash.match(/^#challenge=(.+)$/);
    pendingChallenge = m ? decodeChallenge(decodeURIComponent(m[1])) : null;
    challengeInvalid = !!m && !pendingChallenge;
  }

  /** Drop the challenge from the URL so a reload starts a normal game. */
  function clearChallenge() {
    pendingChallenge = null;
    challengeInvalid = false;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  function renderChallenge() {
    const ch = pendingChallenge;
    el.challengeCard.classList.toggle("hidden", !ch && !challengeInvalid);
    el.challengePlay.classList.toggle("hidden", !ch);
    if (ch) {
      el.challengeDesc.textContent = t(ch.game === "countries" ? "challenge.descCountries" : "challenge.desc", {
        score: fmt(ch.score),
        details: settingsDetails(ch.game, ch.cities.length, ch.timer, ch.showCountry),
      });
    } else if (challengeInvalid) {
      el.challengeDesc.textContent = t("challenge.invalid");
    }
  }

  function shareChallenge() {
    const url = challengeUrl();
    const text = state.challenge
      ? t("share.textBack", { score: fmt(state.score), friend: fmt(state.challenge.score), n: state.rounds.length })
      : t("share.text", { score: fmt(state.score), n: state.rounds.length });
    el.shareLink.value = url;
    el.shareBox.classList.remove("hidden");
    const localNote = location.protocol === "file:" ? ` ${t("share.fileNote")}` : "";
    return shareUrl({ url, text, input: el.shareLink, status: el.shareStatus, copied: t("share.copied"), manual: t("share.copyManually"), note: localNote });
  }

  /** Phones (coarse pointer): the native share sheet. Elsewhere: copy to the clipboard. */
  const canShareNatively = () => !!navigator.share && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches;

  async function shareUrl({ url, text, input, status, copied, manual, note = "" }) {
    if (canShareNatively()) {
      try {
        await navigator.share({ title: "CityFinder", text, url });
        status.textContent = note.trim();
        return;
      } catch (err) {
        if (err && err.name === "AbortError") { status.textContent = ""; return; }
        // fall through to copying
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = copied + note;
    } catch {
      status.textContent = manual + note;
    }
    input.focus();
    input.select();
  }

  // ---------------------------------------------------------------- setup ui
  /** "10 rounds · 30 s per city · country hint", for the given game settings. */
  function settingsDetails(game, rounds, timer, showCountry) {
    const countries = game === "countries";
    const parts = [
      t("summary.rounds", { n: rounds }),
      timer ? t(countries ? "summary.perCountry" : "summary.perCity", { s: timer }) : t("summary.noLimit"),
    ];
    if (!countries) parts.push(showCountry ? t("summary.hint") : t("summary.noHint"));
    return parts.join(" · ");
  }

  function renderSetup() {
    renderChallenge();
    document.querySelectorAll(".segmented[data-setting]").forEach((group) => {
      const key = group.dataset.setting;
      group.querySelectorAll("button").forEach((b) => {
        const value = key === "lang" ? currentLang() : settings[key];
        b.classList.toggle("active", String(value) === b.dataset.value);
      });
    });
    el.showCountry.checked = settings.showCountry;
    const count = CITIES.filter(POOLS[settings.pool].filter).length;
    el.poolNote.textContent = t("options.poolCount", { count });
    const best = store.best[bestKey()];
    el.bestLabel.textContent = best != null ? t("menu.best", { score: fmt(best) }) : "";
    const countries = settings.game === "countries";
    el.poolField.classList.toggle("hidden", countries);
    el.showCountryToggle.classList.toggle("hidden", countries);
    el.modeNote.textContent = countries ? t("options.countriesNote", { count: COUNTRIES.length }) : "";
    el.settingsSummary.textContent =
      `${countries ? t("mode.countries") : t(POOLS[settings.pool].label)} · ${settingsDetails(settings.game, settings.rounds, settings.timer, settings.showCountry)}`;
  }

  document.querySelectorAll(".segmented[data-setting]").forEach((group) => {
    group.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const key = group.dataset.setting;
      settings[key] = key === "pool" || key === "lang" || key === "game" ? b.dataset.value : Number(b.dataset.value);
      store.settings = settings;
      saveStore();
      if (key === "lang") i18n.setLanguage(currentLang());
      renderSetup();
    });
  });
  el.showCountry.addEventListener("change", () => {
    settings.showCountry = el.showCountry.checked;
    store.settings = settings;
    saveStore();
    renderSetup();
  });

  el.startBtn.addEventListener("click", startGame);
  el.optionsBtn.addEventListener("click", showOptions);
  el.optionsBack.addEventListener("click", showMainMenu);
  el.optionsDone.addEventListener("click", showMainMenu);
  el.confirmBtn.addEventListener("click", () => submitGuess(false));
  el.nextBtn.addEventListener("click", nextRound);
  el.quitBtn.addEventListener("click", () => (state.mode === "multi" ? multiplayer.quit() : showMenu()));
  el.againBtn.addEventListener("click", startGame);
  el.menuBtn.addEventListener("click", showMenu);
  el.challengePlay.addEventListener("click", startChallenge);
  el.challengeDismiss.addEventListener("click", () => { clearChallenge(); renderSetup(); });
  el.shareBtn.addEventListener("click", shareChallenge);
  el.shareLink.addEventListener("focus", () => el.shareLink.select());
  // A challenge or invite link pasted into an already-open tab only changes the hash.
  window.addEventListener("hashchange", () => {
    const room = roomFromUrl();
    if (room) { multiplayer.join(room); return; }
    readChallengeFromUrl();
    if (pendingChallenge || challengeInvalid) {
      multiplayer.leave();
      showMenu();
    }
  });

  /** Room code from an invite link (#room=K7QF2M), or null. */
  function roomFromUrl() {
    const m = location.hash.match(/^#room=([A-Za-z0-9]{6})$/);
    return m ? m[1].toUpperCase() : null;
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
    if (state.phase === "guessing" && overlay.guess) { e.preventDefault(); submitGuess(false); }
    else if (state.phase === "result") { e.preventDefault(); nextRound(); }
  });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 120);
  });

  // ---------------------------------------------------------------- multiplayer
  multiplayer = window.CityFinderMultiplayer.init({
    el, t, fmt, fmt1, formatKm, cityName, countryName, targetName, CITIES, COUNTRIES, POOLS, shuffle, measure, showAnswer, settingsDetails, store, saveStore, settings,
    checksum: () => checksum(CITIES),
    scoring: { RULES, distanceKm, pointsFor, timeFactor },
    overlay, drawOverlay, zoomToPoints, resetZoom, showMenu, shareUrl, canShareNatively,
    /** Show the setup panel (for the lobby and its screens), hiding the game. */
    showSetup() {
      cancelAnimationFrame(state.raf);
      state.phase = "setup";
      el.hud.classList.add("hidden");
      el.actionBar.classList.add("hidden");
      el.summary.classList.add("hidden");
      el.mainMenu.classList.add("hidden");
      el.optionsMenu.classList.add("hidden");
      el.setup.classList.remove("hidden");
    },
    /** Play one multiplayer round: the guess comes back through multiplayer.onSubmit. */
    playRound(city, cfg, roundText, scoreText) {
      state.mode = "multi";
      state.cfg = cfg;
      showGameUI();
      showRoundPrompt(city, roundText, scoreText);
    },
    /** Stop the round's timer and input (the host has ended the round). */
    stopRound() {
      cancelAnimationFrame(state.raf);
      state.phase = "mp-result";
      el.prompt.classList.remove("grace");
      el.promptLabel.textContent = t("hud.find");
      el.confirmBtn.classList.add("hidden");
      el.hint.classList.add("hidden");
    },
  });
  $("mp-btn").addEventListener("click", () => multiplayer.host());

  i18n.setLanguage(currentLang());
  readChallengeFromUrl();
  layout();
  renderSetup();
  if (pendingChallenge) el.challengePlay.focus();
  const invite = roomFromUrl();
  if (invite) multiplayer.join(invite);
})();
