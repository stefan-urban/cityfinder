# CityFinder

A browser game: each round names a city (all national capitals plus the largest cities with 2M+ inhabitants, at most 5 per country) and you click where you think it is on a blank political world map. Points depend on how far off you are.

## Play locally

Open `index.html` in a browser by double-clicking it. That's all: everything is bundled, with no build step, no server and no internet connection needed.

## Gameplay

- **Modes:** *Cities* (default) or *Countries*. In the Countries mode each round names one of 197 countries; a click inside it scores 1000 points, a click outside scores by the distance to its nearest border (same points curve and time penalty). The map colours stay the same; after the guess the country is outlined. City pool and country hint only apply to the Cities mode, best scores are kept per mode, challenge links work in both, and live multiplayer is Cities-only for now.
- **Pools:** Capitals (200) · Large cities ≥ 2M (134, including big capitals) · Mixed (279). At most 5 cities per country; capitals are always included.
- **Rounds:** 5 / 10 / 15 / 20, and **timer:** 15 s / 30 s / 60 s / none. When time runs out, the current pin is submitted, or the round scores 0 if there is none.
- **Hint:** optionally show the country next to the city name.
- **Controls:** mouse wheel or pinch to zoom, drag to pan, click to place or move the pin. **Double-click** to place the pin and answer in one step, or press Enter to confirm. While the result is shown, click anywhere on the map (or press Enter) for the next city.
- Settings live in the **Options** submenu; the start screen only shows Play.
- **Languages:** English and German (UI, city and country names, number formatting). The game starts in the browser's language and can be switched in Options; an explicit choice is saved together with the other settings.
- **Best scores** are kept per settings combination in `localStorage`.
- **Play with friends (live multiplayer):** one player hosts a room and shares the invite link (`…/#room=K7QF2M`) or the 6-character code. Up to 6 players join a lobby, where the host picks the settings and starts the game. After a 3-2-1 countdown everyone gets the same city at the same time. A round ends when everyone has answered or the timer runs out (with "No limit" the host can end it). After each round, all pins are shown on the map with a scoreboard. The host moves on to the next city, and at the end there is a final ranking with a rematch option. Players who reload or lose their connection get their seat back within 60 s. Multiplayer needs the relay server (see below) and doesn't count towards best scores; single-player still works offline.
- **Challenge a friend:** after a game, the summary screen creates a link (native share sheet on phones, copied to the clipboard on desktop). Whoever opens it can play the same cities with the same timer and hint, and sees both scores round by round at the end, from where they can send their own result back. The whole challenge is stored in the URL fragment (`#challenge=…`), so it works on any static host with no backend. Challenge games don't count towards best scores. Links only work where the game is hosted, not from a `file://` copy, and they stop working (with a message) if the city data is regenerated.

### Scoring (`js/scoring.js`)

| Distance | Points |
|---|---|
| ≤ 20 km | 1000 |
| 100 km | 849 |
| 250 km | 624 |
| 500 km | 371 |
| 1000 km | 124 |
| ≥ 2000 km | 0 |

It is an exponential decay rescaled to reach exactly 0 at the 2000 km cutoff.

**Time penalty:** answers given within the first 2 seconds keep their full points. After that, the round's points shrink linearly, down to 50% at the time limit. With "No limit", they reach 50% at 60 s.

You can tune all of this with `RULES` in `js/scoring.js`.

## Hosting on a server

The game is purely static. Copy these items to any web server's document root:

```
index.html  css/  js/  data/  vendor/
```

For example, with nginx you only need a `root /var/www/cityfinder;` server block. To test over HTTP locally, run `python -m http.server` in this folder.

### Multiplayer relay (`server/`)

"Play with friends" needs a small WebSocket relay (Node.js 18+, one dependency: `ws`). It creates rooms, enforces the 6-player limit, forwards messages between the players in a room and deletes rooms after 30 minutes without activity. It has no game logic and stores nothing on disk: the host's browser picks the cities and computes the scores. Everything else stays static.

**Try it locally** (serves the game and the relay together):

```
cd server
npm install
npm run dev          # open http://127.0.0.1:8080/ in two browser windows
```

**Production:** run the relay next to the web server and proxy `/ws` to it. The game connects to `/ws` on its own host by default, so no configuration is needed. To use a different address, add `?ws=wss://example.com/ws` to the page URL, or set `window.CITYFINDER_WS_URL` before `js/net.js` loads.

```
cd /opt/cityfinder/server && npm ci --omit=dev
PORT=8080 HOST=127.0.0.1 ALLOWED_ORIGINS=https://cityfinder.example.com node relay.mjs
```

Or with Docker (no Node.js needed on the server; `server/compose.yaml` publishes the relay on `127.0.0.1:8090` only):

```
cd server
RELAY_PORT=8090 ALLOWED_ORIGINS=https://cityfinder.example.com docker compose up -d --build
```

nginx:

```nginx
location /ws {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
}
```

systemd (`/etc/systemd/system/cityfinder-relay.service`):

```ini
[Unit]
Description=CityFinder multiplayer relay
After=network.target

[Service]
WorkingDirectory=/opt/cityfinder/server
ExecStart=/usr/bin/node relay.mjs
Environment=PORT=8080 HOST=127.0.0.1 ALLOWED_ORIGINS=https://cityfinder.example.com
Restart=on-failure
DynamicUser=yes

[Install]
WantedBy=multi-user.target
```

Settings (environment variables): `PORT` (8080), `HOST` (127.0.0.1), `ALLOWED_ORIGINS` (comma-separated; default: any origin), `STATIC_DIR` (also serve the game; mainly for local testing). Limits such as message size (4 KB), message rate, room count and the rejoin window are in `DEFAULTS` in `server/relay.mjs`. `GET /healthz` answers `ok`.

**Tests:** `npm test` (relay unit tests) and `npm run test:e2e` (two to three real browser sessions playing a full game, using an installed Chrome or Edge via `playwright-core`; set `PW_CHANNEL=chrome` or `msedge` to pick one).

## Project layout

```
index.html            markup for the map, HUD, setup and summary screens
css/style.css         styling
js/i18n.js            UI translations (en, de) and language detection
js/scoring.js         distance (haversine) and points formula
js/net.js             WebSocket connection to the relay, with reconnects
js/multiplayer.js     lobby, synchronised rounds, scoreboards (the host runs the game)
js/app.js             map rendering (D3), zoom, game loop, UI
server/relay.mjs      multiplayer relay server (rooms + message forwarding)
server/test/          relay unit tests and browser end-to-end test
data/cities.js        generated city list
data/world.js         generated country outlines (TopoJSON, 1:50m)
vendor/               d3 7.9.0, topojson-client 3.1.0
tools/build-data.mjs  regenerates data/ from the sources below
```

### Regenerating the data

```
node tools/build-data.mjs ne_10m_populated_places.geojson countries-50m.json
```

Sources (public domain):
- Natural Earth populated places: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_populated_places.geojson (full version; provides the German `NAME_DE`)
- world-atlas: https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json

The script's `LARGE_CITY_MIN_POP` controls which non-capital cities are included, and `MAX_PER_COUNTRY` sets the per-country limit. German country names come from `Intl.DisplayNames`, with a few manual overrides in the script.

To add another language, add a block to `STRINGS` in `js/i18n.js`, add a button in the Language option in `index.html`, and add the localized city and country names in the build script.

## License

The game code is released under the [MIT License](LICENSE).

Bundled third-party components keep their own licenses:
- [D3](https://github.com/d3/d3) 7.9.0 (`vendor/d3.min.js`): ISC License
- [topojson-client](https://github.com/topojson/topojson-client) 3.1.0 (`vendor/topojson-client.min.js`): ISC License
- [ws](https://github.com/websockets/ws) (relay server dependency, installed with npm): MIT License
- City and country data from [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas) (`data/`): public domain
