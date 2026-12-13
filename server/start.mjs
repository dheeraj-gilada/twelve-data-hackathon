import http from "node:http";
import { accessControl } from "./access.mjs";
import { readFile } from "node:fs/promises";
import WebSocket, { WebSocketServer } from "ws";
const {
  PORT = 3000,
  LIVE_ENABLED,
  TWELVE_DATA_API_KEY: key,
  PUBLIC_ORIGIN,
  FEED_SYMBOL = "BTC/USD",
  FEED_EXCHANGE = "Binance",
} = process.env;

const origin = PUBLIC_ORIGIN || "http://localhost:" + PORT;
const access = accessControl(origin, process.env.LIVE_ACCESS_HASH);
const local =
  new URL(origin).hostname === "localhost" && !process.env.RAILWAY_PROJECT_ID;
const enabled =
  LIVE_ENABLED === "true" &&
  !!key &&
  access.configured &&
  (local || origin.startsWith("https://"));
const peers = new WebSocketServer({ noServer: true, maxPayload: 1024 });
let socket,
  heartbeat,
  ready = false;
function send(event) {
  for (const peer of peers.clients)
    if (peer.readyState === 1) {
      if (peer.bufferedAmount > 65536) peer.terminate();
      else peer.send(JSON.stringify(event));
    }
}
function connect() {
  const upstream = new WebSocket("wss://ws.twelvedata.com/v1/quotes/price", {
    headers: { "X-TD-APIKEY": key },
    handshakeTimeout: 10000,
  });
  socket = upstream;
  upstream.on("open", () => {
    if (socket !== upstream) return;
    upstream.send(
      JSON.stringify({ action: "subscribe", params: { symbols: FEED_SYMBOL } }),
    );
    heartbeat = setInterval(() => {
      if (upstream.readyState === 1) upstream.send('{"action":"heartbeat"}');
    }, 10000);
  });
  upstream.on("message", (raw) => {
    if (socket !== upstream) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.event === "subscribe-status") {
      ready = msg.success?.some(
        (x) => x.symbol === FEED_SYMBOL && x.exchange === FEED_EXCHANGE,
      );
      if (!ready) {
        send({ event: "denied" });
        upstream.close();
        return;
      }
      send({ event: "ready" });
    }
    if (
      ready &&
      msg.event === "price" &&
      msg.symbol === FEED_SYMBOL &&
      msg.exchange === FEED_EXCHANGE
    )
      send({
        event: "price",
        time: msg.timestamp * 1000,
        price: Number(msg.price),
      });
  });
  upstream.on("error", () => upstream.terminate());
  upstream.on("close", () => {
    if (socket !== upstream) return;
    clearInterval(heartbeat);
    socket = undefined;
    ready = false;
    for (const peer of peers.clients) peer.close(1011);
  });
}
peers.on("connection", (peer, req) => {
  access.attach(req, peer);
  peer.on("error", () => peer.terminate());
  peer.on("close", () => {
    if (!peers.clients.size) {
      clearInterval(heartbeat);
      ready = false;
      socket?.terminate();
      socket = undefined;
    }
  });
  if (!socket) connect();
  else if (ready) peer.send('{"event":"ready"}');
});
const files = new Map([
  [
    "/geist-mono.woff2",
    "node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2",
  ],
  ["/", "demo/index.html"],
  ["/style.css", "demo/style.css"],
  [
    "/geist.woff2",
    "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  ],
]);
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  woff2: "font/woff2",
};
let period = 0,
  requests = 0;
function allowed() {
  const current = Math.floor(Date.now() / 60000);
  if (current !== period) {
    period = current;
    requests = 0;
  }
  return ++requests <= 60;
}
async function history(url) {
  const from = Number(url.searchParams.get("from")),
    until = Number(url.searchParams.get("until"));
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(until) ||
    from <= 0 ||
    until <= from ||
    until - from > 5000 * 60000 ||
    until > Date.now() + 60000
  )
    throw Error();
  const date = (t) => new Date(t).toISOString().slice(0, 19);
  const params = new URLSearchParams({
    symbol: FEED_SYMBOL,
    exchange: FEED_EXCHANGE,
    interval: "1min",
    timezone: "UTC",
    start_date: date(from),
    end_date: date(until - 1000),
  });
  const res = await fetch("https://api.twelvedata.com/time_series?" + params, {
    headers: { Authorization: "apikey " + key },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error();
  const data = await res.json();
  if (data.code === 400 && /no data|no records/i.test(data.message ?? ""))
    return [];
  if (data.meta?.symbol !== FEED_SYMBOL || data.meta.exchange !== FEED_EXCHANGE)
    throw Error();
  return data.values.map((b) => ({
    time: Date.parse(b.datetime.replace(" ", "T") + "Z"),
    open: +b.open,
    high: +b.high,
    low: +b.low,
    close: +b.close,
  }));
}
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; connect-src 'self' " +
      new URL(origin).origin.replace(/^http/, "ws") +
      "; frame-ancestors 'self'; object-src 'none'; base-uri 'none'",
  );
  const reply = (status, body, type = "application/json") => {
    res.writeHead(status, { "Content-Type": type });
    res.end(body);
  };
  try {
    const url = new URL(req.url, "http://localhost"),
      path = url.pathname;
    if (["/config", "/session", "/history"].includes(path))
      res.setHeader("Cache-Control", "no-store");
    if (path === "/session" && enabled) {
      if (!allowed()) return reply(429, "{}");
      return reply(await access.login(req, res), "");
    }
    if (req.method !== "GET") return reply(405, "{}");
    if (path === "/config")
      return reply(
        200,
        JSON.stringify({
          live: enabled,
          privateLive: enabled && access.required,
          authorized: enabled && access.authenticate(req),
          symbol: FEED_SYMBOL,
          exchange: FEED_EXCHANGE,
        }),
      );
    if (path === "/history" && enabled) {
      if (!access.authenticate(req)) return reply(401, "{}");
      if (
        req.headers.host !== new URL(origin).host ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        return reply(403, "{}");
      if (!allowed()) return reply(429, "{}");
      res.setHeader("Cache-Control", "no-store");
      return reply(200, JSON.stringify(await history(url)));
    }
    let file = files.get(path);
    if (/^\/(app|live|replay|inspector)\.js$/.test(path)) file = "demo" + path;
    if (/^\/dist\/(?:[a-z]+\/)?[a-z]+\.js$/.test(path)) file = path.slice(1);
    if (!file) return reply(404, "{}");
    reply(200, await readFile(file), types[file.split(".").pop()]);
  } catch {
    reply(503, "{}");
  }
});
server.on("upgrade", (req, socket, head) => {
  if (
    !enabled ||
    req.url !== "/stream" ||
    !access.authenticate(req) ||
    req.headers.origin !== origin ||
    peers.clients.size >= 32 ||
    !allowed()
  )
    return socket.destroy();
  peers.handleUpgrade(req, socket, head, (peer) =>
    peers.emit("connection", peer, req),
  );
});
server.listen(Number(PORT), enabled && local ? "127.0.0.1" : "0.0.0.0", () =>
  console.log("MinuteLens listening on", PORT),
);
