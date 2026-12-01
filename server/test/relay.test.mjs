// Unit tests for the relay: node --test test/relay.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { createRelay, cleanName } from "../relay.mjs";

let relay;
let url;

before(async () => {
  relay = createRelay({ rejoinMs: 300, maxRooms: 50 });
  const port = await relay.listen(0);
  url = `ws://127.0.0.1:${port}/ws`;
});
after(() => relay.close());

/** A test client that queues incoming messages and lets tests await specific ones. */
function client() {
  const ws = new WebSocket(url);
  const queue = [];
  const waiters = [];
  ws.on("message", (buf) => {
    const msg = JSON.parse(buf.toString());
    const i = waiters.findIndex((w) => w.match(msg));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else queue.push(msg);
  });
  const opened = new Promise((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); });
  return {
    ws,
    opened,
    send: (m) => ws.send(JSON.stringify(m)),
    next(t, pred = () => true, ms = 2000) {
      const match = (m) => m.t === t && pred(m);
      const i = queue.findIndex(match);
      if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { match, resolve };
        waiters.push(w);
        setTimeout(() => {
          const j = waiters.indexOf(w);
          if (j >= 0) { waiters.splice(j, 1); reject(new Error(`timeout waiting for "${t}"`)); }
        }, ms);
      });
    },
    /** Resolves to true if no message of this type arrives within `ms`. */
    async none(t, ms = 150) {
      try { await this.next(t, () => true, ms); return false; } catch { return true; }
    },
    close: () => ws.close(),
  };
}

async function hostRoom(name = "Host") {
  const h = client();
  await h.opened;
  h.send({ t: "create", name, check: "abc123" });
  const w = await h.next("welcome");
  await h.next("lobby");
  return { h, code: w.room, welcome: w };
}

async function joinRoom(code, name, extra = {}) {
  const c = client();
  await c.opened;
  c.send({ t: "join", room: code, name, check: "abc123", ...extra });
  return c;
}

test("cleanName trims, strips control characters and caps the length", () => {
  assert.equal(cleanName("  Anna  "), "Anna");
  assert.equal(cleanName("a\u0000b‮c"), "abc");
  assert.equal(cleanName("x".repeat(40)), "x".repeat(16));
  assert.equal(cleanName(""), "Player");
  assert.equal(cleanName(null), "Player");
});

test("create gives a 6-character code without look-alike characters", async () => {
  const { h, code, welcome } = await hostRoom();
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(welcome.host, true);
  assert.equal(welcome.started, false);
  h.close();
});

test("join, lobby, settings, duplicate names, relay routing", async () => {
  const { h, code } = await hostRoom("Anna");
  const b = await joinRoom(code, "Anna");
  const wb = await b.next("welcome");
  assert.equal(wb.host, false);

  const lobby = await h.next("lobby", (m) => m.players.length === 2);
  assert.deepEqual(lobby.players.map((p) => p.name), ["Anna", "Anna (2)"]);
  assert.deepEqual(lobby.players.map((p) => p.color), [0, 1]);

  h.send({ t: "settings", settings: { rounds: 5 } });
  assert.equal((await b.next("lobby", (m) => m.settings)).settings.rounds, 5);

  b.send({ t: "settings", settings: { rounds: 20 } });
  assert.equal((await b.next("error")).code, "notHost");

  // host → everyone else; player → host only
  const c = await joinRoom(code, "Cleo");
  await c.next("welcome");
  h.send({ t: "relay", data: { t: "round", n: 0 } });
  assert.deepEqual((await b.next("relay")).data, { t: "round", n: 0 });
  assert.deepEqual((await c.next("relay")).data, { t: "round", n: 0 });
  assert.ok(await h.none("relay"));

  b.send({ t: "relay", data: { t: "guess", n: 0 } });
  const g = await h.next("relay");
  assert.equal(g.from, wb.id);
  assert.ok(await c.none("relay"));

  // host → one player
  h.send({ t: "relay", to: wb.id, data: { t: "sync" } });
  assert.equal((await b.next("relay")).data.t, "sync");
  assert.ok(await c.none("relay"));

  [h, b, c].forEach((x) => x.close());
});

test("errors: not found, wrong data version, full, started", async () => {
  const { h, code } = await hostRoom();
  const x = await joinRoom("ZZZZZZ", "X");
  assert.equal((await x.next("error")).code, "notFound");
  const v = client();
  await v.opened;
  v.send({ t: "join", room: code, name: "V", check: "other" });
  assert.equal((await v.next("error")).code, "version");

  const guests = [];
  for (let i = 0; i < 5; i++) {
    const g = await joinRoom(code, `P${i}`);
    await g.next("welcome");
    guests.push(g);
  }
  const seventh = await joinRoom(code, "Seven");
  assert.equal((await seventh.next("error")).code, "full");

  guests.pop().send({ t: "leave" });
  await h.next("lobby", (m) => m.players.length === 5);
  h.send({ t: "lock", started: true });
  await h.next("lobby", (m) => m.started);
  const late = await joinRoom(code, "Late");
  assert.equal((await late.next("error")).code, "started");

  [h, x, v, seventh, late, ...guests].forEach((c) => c.close());
});

test("rejoin with token keeps the seat; dropped players are removed after the grace period", async () => {
  const { h, code } = await hostRoom();
  const b = await joinRoom(code, "Ben");
  const wb = await b.next("welcome");
  h.send({ t: "lock", started: true });
  await b.next("lobby", (m) => m.started);

  b.close();
  const dropped = await h.next("lobby", (m) => m.players.some((p) => p.id === wb.id && !p.connected));
  assert.ok(dropped);

  const b2 = await joinRoom(code, "ignored", { token: wb.token });
  const w2 = await b2.next("welcome");
  assert.equal(w2.id, wb.id);
  assert.equal(w2.started, true);
  assert.equal((await h.next("rejoined")).id, wb.id);
  await h.next("lobby", (m) => m.players.find((p) => p.id === wb.id)?.connected);

  b2.close();
  // rejoinMs is 300 in these tests
  await h.next("lobby", (m) => !m.players.some((p) => p.id === wb.id), 2000);
  h.close();
});

test("kick removes the player and tells them", async () => {
  const { h, code } = await hostRoom();
  const b = await joinRoom(code, "Ben");
  const wb = await b.next("welcome");
  h.send({ t: "kick", id: wb.id });
  await b.next("kicked");
  await h.next("lobby", (m) => m.players.length === 1);
  b.send({ t: "relay", data: {} });
  assert.equal((await b.next("error")).code, "notInRoom");
  [h, b].forEach((c) => c.close());
});

test("host leaving closes the room for everyone", async () => {
  const { h, code } = await hostRoom();
  const b = await joinRoom(code, "Ben");
  await b.next("welcome");
  h.send({ t: "leave" });
  assert.equal((await b.next("closed")).reason, "hostLeft");
  assert.equal(relay.rooms.has(code), false);
  [h, b].forEach((c) => c.close());
});

test("oversized and flooding connections are closed", async () => {
  const big = client();
  await big.opened;
  const closedBig = new Promise((r) => big.ws.once("close", (code) => r(code)));
  big.ws.send("x".repeat(10_000));
  assert.equal(await closedBig, 1009);

  const flood = client();
  await flood.opened;
  const closedFlood = new Promise((r) => flood.ws.once("close", (code) => r(code)));
  for (let i = 0; i < 100; i++) flood.ws.send("{}");
  assert.equal(await closedFlood, 1008);
});

test("malformed messages get an error, not a crash", async () => {
  const c = client();
  await c.opened;
  c.ws.send("not json");
  assert.equal((await c.next("error")).code, "invalid");
  c.send({ t: "create", name: "x", check: "BAD CHECK!" });
  assert.equal((await c.next("error")).code, "invalid");
  c.send({ t: "whatever" });
  assert.equal((await c.next("error")).code, "notInRoom");
  c.close();
});
