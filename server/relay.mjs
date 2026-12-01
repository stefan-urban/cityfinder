#!/usr/bin/env node
// CityFinder multiplayer relay.
//
// A small WebSocket server that manages rooms and forwards messages between the
// players of a room. It holds no game logic: the host's browser picks the
// cities, collects guesses and computes the scores (see js/multiplayer.js).
//
//   node server/relay.mjs                    WebSocket at ws://127.0.0.1:8080/ws
//   node server/relay.mjs --static .         also serve the game itself (local testing)
//
// Environment: PORT (8080), HOST (127.0.0.1), STATIC_DIR, ALLOWED_ORIGINS
// (comma-separated list of allowed Origin headers; default: any).

import http from "node:http";
import path from "node:path";
import { randomBytes, randomInt } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";

export const DEFAULTS = {
  maxPlayers: 6,
  maxRooms: 500,
  maxConnections: 3000,
  maxMessageBytes: 4096,
  nameMax: 16,
  roomIdleMs: 30 * 60_000, // rooms without any message for this long are closed
  rejoinMs: 60_000,        // a dropped player keeps their seat this long
  ratePerSec: 10,          // sustained messages per connection
  rateBurst: 30,
  heartbeatMs: 30_000,
  sweepMs: 60_000,
  staticDir: null,
  allowedOrigins: null,    // array of Origin values, or null for any
};

// No look-alike characters (0/O, 1/I/L): 31^6 ≈ 890 million codes.
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
const CHECK_RE = /^[0-9a-z]{1,16}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const STATIC_TOP = new Set(["index.html", "css", "js", "data", "vendor"]);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/** Trim, drop control/format characters, collapse whitespace, cap the length. */
export function cleanName(raw, max = DEFAULTS.nameMax) {
  const s = String(raw ?? "").normalize("NFC").replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(s).slice(0, max).join("").trim() || "Player";
}

export function createRelay(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const rooms = new Map();
  const staticRoot = cfg.staticDir ? path.resolve(cfg.staticDir) : null;

  const server = http.createServer((req, res) => {
    handleHttp(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: cfg.maxMessageBytes });

  server.on("upgrade", (req, socket, head) => {
    const reject = (status) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    };
    let pathname;
    try { ({ pathname } = new URL(req.url, "http://localhost")); } catch { return reject("400 Bad Request"); }
    if (pathname !== "/ws") return reject("404 Not Found");
    if (cfg.allowedOrigins && !cfg.allowedOrigins.includes(req.headers.origin)) return reject("403 Forbidden");
    if (wss.clients.size >= cfg.maxConnections) return reject("503 Service Unavailable");
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.tokens = cfg.rateBurst;
    ws.refilled = Date.now();
    ws.room = null;
    ws.player = null;
    ws.on("pong", () => { ws.isAlive = true; });
    ws.on("message", (buf, isBinary) => {
      if (!takeToken(ws)) { ws.close(1008, "rate limit"); return; }
      if (isBinary) return sendErr(ws, "invalid");
      let msg;
      try { msg = JSON.parse(buf.toString("utf8")); } catch { return sendErr(ws, "invalid"); }
      if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return sendErr(ws, "invalid");
      handle(ws, msg);
    });
    ws.on("close", () => onDisconnect(ws));
    ws.on("error", () => {});
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, cfg.heartbeatMs);

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (now - room.lastActive > cfg.roomIdleMs) closeRoom(room, "idle");
    }
  }, cfg.sweepMs);

  // ------------------------------------------------------------ messages
  function takeToken(ws) {
    const now = Date.now();
    ws.tokens = Math.min(cfg.rateBurst, ws.tokens + ((now - ws.refilled) / 1000) * cfg.ratePerSec);
    ws.refilled = now;
    if (ws.tokens < 1) return false;
    ws.tokens -= 1;
    return true;
  }

  function send(ws, msg) {
    if (ws && ws.readyState === ws.OPEN) ws.send(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  function sendErr(ws, code) { send(ws, { t: "error", code }); }

  function handle(ws, msg) {
    if (msg.t === "create") return onCreate(ws, msg);
    if (msg.t === "join") return onJoin(ws, msg);

    const room = ws.room;
    const p = ws.player;
    if (!room || !p) return sendErr(ws, "notInRoom");
    room.lastActive = Date.now();
    const isHost = p.id === room.hostId;

    switch (msg.t) {
      case "name":
        p.name = uniqueName(room, cleanName(msg.name, cfg.nameMax), p.id);
        return broadcastLobby(room);
      case "settings":
        if (!isHost) return sendErr(ws, "notHost");
        if (!msg.settings || typeof msg.settings !== "object" || Array.isArray(msg.settings)) return sendErr(ws, "invalid");
        room.settings = msg.settings;
        return broadcastLobby(room);
      case "lock":
        if (!isHost) return sendErr(ws, "notHost");
        room.started = !!msg.started;
        return broadcastLobby(room);
      case "relay":
        return onRelay(room, p, msg);
      case "kick": {
        if (!isHost) return sendErr(ws, "notHost");
        const target = room.players.get(String(msg.id));
        if (!target || target === p) return sendErr(ws, "invalid");
        send(target.ws, { t: "kicked" });
        return removePlayer(room, target);
      }
      case "leave":
        return removePlayer(room, p);
      default:
        return sendErr(ws, "invalid");
    }
  }

  function onCreate(ws, msg) {
    if (ws.player || !CHECK_RE.test(msg.check)) return sendErr(ws, "invalid");
    if (rooms.size >= cfg.maxRooms) return sendErr(ws, "busy");
    let code;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    } while (rooms.has(code));
    const room = { code, check: msg.check, players: new Map(), hostId: null, settings: null, started: false, lastActive: Date.now(), nextId: 1 };
    rooms.set(code, room);
    const p = addPlayer(room, ws, msg.name);
    room.hostId = p.id;
    welcome(ws, room, p);
    broadcastLobby(room);
  }

  function onJoin(ws, msg) {
    if (ws.player) return sendErr(ws, "invalid");
    const code = String(msg.room ?? "").toUpperCase();
    const room = CODE_RE.test(code) ? rooms.get(code) : null;
    if (!room) return sendErr(ws, "notFound");
    if (msg.check !== room.check) return sendErr(ws, "version");

    // Rejoin: the token puts a player back into their seat (also mid-game).
    if (typeof msg.token === "string" && TOKEN_RE.test(msg.token)) {
      const seat = [...room.players.values()].find((q) => q.token === msg.token);
      if (seat) {
        if (seat.ws && seat.ws !== ws) {
          const old = seat.ws;
          unbind(old);
          old.close(4000, "replaced");
        }
        clearTimeout(seat.dropTimer);
        seat.dropTimer = null;
        bind(ws, room, seat);
        room.lastActive = Date.now();
        welcome(ws, room, seat);
        if (seat.id !== room.hostId) send(room.players.get(room.hostId)?.ws, { t: "rejoined", id: seat.id });
        return broadcastLobby(room);
      }
    }

    if (room.started) return sendErr(ws, "started");
    if (room.players.size >= cfg.maxPlayers) return sendErr(ws, "full");
    const p = addPlayer(room, ws, msg.name);
    room.lastActive = Date.now();
    welcome(ws, room, p);
    broadcastLobby(room);
  }

  function onRelay(room, p, msg) {
    if (msg.data === undefined) return sendErr(p.ws, "invalid");
    const out = JSON.stringify({ t: "relay", from: p.id, data: msg.data });
    if (p.id === room.hostId) {
      if (msg.to != null) send(room.players.get(String(msg.to))?.ws, out);
      else for (const q of room.players.values()) if (q !== p) send(q.ws, out);
    } else {
      // Players only ever talk to the host (the game master).
      send(room.players.get(room.hostId)?.ws, out);
    }
  }

  // ------------------------------------------------------------ rooms / seats
  function bind(ws, room, p) {
    p.ws = ws;
    p.connected = true;
    ws.room = room;
    ws.player = p;
  }
  function unbind(ws) {
    ws.room = null;
    ws.player = null;
  }

  function addPlayer(room, ws, rawName) {
    const used = new Set([...room.players.values()].map((q) => q.color));
    let color = 0;
    while (used.has(color)) color++;
    const p = {
      id: String(room.nextId++),
      name: uniqueName(room, cleanName(rawName, cfg.nameMax)),
      color,
      token: randomBytes(18).toString("base64url"),
      ws: null,
      connected: false,
      dropTimer: null,
    };
    room.players.set(p.id, p);
    bind(ws, room, p);
    return p;
  }

  function uniqueName(room, name, exceptId) {
    const taken = new Set([...room.players.values()].filter((q) => q.id !== exceptId).map((q) => q.name));
    if (!taken.has(name)) return name;
    let n = 2;
    while (taken.has(`${name} (${n})`)) n++;
    return `${name} (${n})`;
  }

  function welcome(ws, room, p) {
    send(ws, { t: "welcome", room: room.code, id: p.id, token: p.token, host: p.id === room.hostId, started: room.started });
  }

  function lobbyMessage(room) {
    const players = [...room.players.values()].map((q) => ({
      id: q.id, name: q.name, color: q.color, host: q.id === room.hostId, connected: q.connected,
    }));
    return JSON.stringify({ t: "lobby", room: room.code, players, settings: room.settings, started: room.started });
  }

  function broadcastLobby(room) {
    if (!rooms.has(room.code)) return;
    const msg = lobbyMessage(room);
    for (const q of room.players.values()) send(q.ws, msg);
  }

  function onDisconnect(ws) {
    const { room, player: p } = ws;
    if (!p) return;
    unbind(ws);
    if (p.ws !== ws) return;
    p.ws = null;
    p.connected = false;
    p.dropTimer = setTimeout(() => removePlayer(room, p), cfg.rejoinMs);
    broadcastLobby(room);
  }

  function removePlayer(room, p) {
    clearTimeout(p.dropTimer);
    room.players.delete(p.id);
    if (p.ws) unbind(p.ws);
    p.ws = null;
    if (p.id === room.hostId) closeRoom(room, "hostLeft");
    else if (room.players.size === 0) closeRoom(room, "empty");
    else broadcastLobby(room);
  }

  function closeRoom(room, reason) {
    if (!rooms.delete(room.code)) return;
    for (const q of room.players.values()) {
      clearTimeout(q.dropTimer);
      if (q.ws) {
        send(q.ws, { t: "closed", reason });
        unbind(q.ws);
      }
    }
    room.players.clear();
  }

  // ------------------------------------------------------------ http
  async function handleHttp(req, res) {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok\n");
      return;
    }
    if (!staticRoot || (req.method !== "GET" && req.method !== "HEAD")) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found\n");
      return;
    }
    let rel;
    try { rel = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1)); } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    const file = path.resolve(staticRoot, rel);
    const top = path.relative(staticRoot, file).split(path.sep)[0];
    const info = file.startsWith(staticRoot + path.sep) && STATIC_TOP.has(top) ? await stat(file).catch(() => null) : null;
    if (!info || !info.isFile()) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found\n");
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "content-length": info.size,
      "cache-control": "no-cache",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  }

  return {
    server,
    wss,
    rooms,
    config: cfg,
    listen(port = 8080, host = "127.0.0.1") {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => resolve(server.address().port));
      });
    },
    close() {
      clearInterval(heartbeat);
      clearInterval(sweep);
      for (const room of [...rooms.values()]) closeRoom(room, "shutdown");
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// ------------------------------------------------------------ cli
const isMain = process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase() === import.meta.url.toLowerCase();

if (isMain) {
  const args = process.argv.slice(2);
  const si = args.indexOf("--static");
  const staticDir = si >= 0 && args[si + 1] ? args[si + 1] : process.env.STATIC_DIR || null;
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
    : null;
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.HOST || "127.0.0.1";
  const relay = createRelay({ staticDir, allowedOrigins });
  relay.listen(port, host).then((p) => {
    const extra = staticDir ? `, game at http://${host}:${p}/` : "";
    console.log(`CityFinder relay: ws://${host}:${p}/ws${extra}`);
  });
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => relay.close().then(() => process.exit(0)));
  }
}
