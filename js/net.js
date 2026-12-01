// WebSocket connection to the multiplayer relay (server/relay.mjs), with
// automatic reconnects. Message meaning lives in js/multiplayer.js.
(function () {
  "use strict";

  // Retry delays after a dropped connection: about 55 s in total, which fits
  // inside the server's 60 s window for getting your seat back.
  const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 8000, 8000, 8000, 8000, 8000];

  /**
   * Relay address: `?ws=` in the page URL, else window.CITYFINDER_WS_URL, else
   * /ws on the same host. Null when opened from a file (no host to talk to).
   */
  function defaultUrl() {
    const fromQuery = new URLSearchParams(location.search).get("ws");
    if (fromQuery) return fromQuery;
    if (window.CITYFINDER_WS_URL) return window.CITYFINDER_WS_URL;
    if (location.protocol !== "http:" && location.protocol !== "https:") return null;
    return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
  }

  /**
   * Opens a connection. `hello()` is called after every (re)connect and its
   * return value is sent first, so the caller can create or rejoin a room.
   * `onStatus` receives "open", "reconnecting", "reconnected", "unavailable"
   * (never connected) or "lost" (gave up reconnecting).
   */
  function connect(url, { hello, onMessage, onStatus }) {
    let ws = null;
    let closed = false;
    let everOpen = false;
    let attempt = 0;
    let timer = 0;

    function open() {
      try {
        ws = new WebSocket(url);
      } catch {
        retry();
        return;
      }
      ws.onopen = () => {
        const first = !everOpen;
        everOpen = true;
        attempt = 0;
        onStatus(first ? "open" : "reconnected");
        const msg = hello();
        if (msg) send(msg);
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg && typeof msg.t === "string") onMessage(msg);
      };
      ws.onclose = () => {
        ws = null;
        if (!closed) retry();
      };
    }

    function retry() {
      // A server that never answered is most likely not there at all.
      if (!everOpen && attempt >= 1) return giveUp("unavailable");
      if (attempt >= BACKOFF_MS.length) return giveUp("lost");
      if (everOpen) onStatus("reconnecting");
      timer = setTimeout(open, BACKOFF_MS[attempt++]);
    }

    function giveUp(status) {
      closed = true;
      onStatus(status);
    }

    function send(msg) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(msg));
      return true;
    }

    function close() {
      closed = true;
      clearTimeout(timer);
      if (ws) ws.close(1000);
      ws = null;
    }

    open();
    return { send, close };
  }

  window.CityFinderNet = { defaultUrl, connect };
})();
