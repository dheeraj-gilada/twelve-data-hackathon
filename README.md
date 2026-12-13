# MinuteLens

[Open the demo](https://minute-lens-production.up.railway.app) · [Product specification and acceptance criteria](SPEC.md)

A TypeScript and Canvas candlestick library. Inspect the minutes behind a five-minute candle and see how completed history changed a partially observed price. The public demo uses deterministic synthetic data.

## Run locally

Use Node.js 22 or later with npm. From a fresh checkout run `npm ci && npm run demo`, then open [localhost:3000](http://localhost:3000). Replay works without a key. Run `npm test` for the model suite and `npm run check` for type and formatting checks.

Select **10:02** to find the low, then **10:03** to see the high change by 175.00. **Replay interruption** walks through the disconnect, resubscription and delayed history in about ten seconds. Click or tap a different column to inspect it. Drag or swipe to pan, pinch or scroll to zoom. With the chart focused use arrows, Enter, Escape and +/−. Latest returns to the newest bar.

## Embed on a plain page

After building, serve the entire `dist/` directory alongside this HTML. Give the container an explicit height. The browser module and generated declarations share the same API.

```html
<div id="market" style="height: 360px"></div>
<script type="module">
  import { createChart, bucket, minute } from "./dist/index.js";
  const chart = createChart(document.querySelector("#market"));
  const now = Date.now();
  const previous = bucket(now) - minute;
  chart.setTimeframe(1);
  chart.setHistory([
    { time: previous, open: 100, high: 104, low: 98, close: 101 },
  ]);
  chart.push({ time: now, price: 102 });
  window.addEventListener("pagehide", () => chart.destroy(), { once: true });
</script>
```

Use UTC epoch milliseconds. Supply one series per instrument and venue. Call `setSeries(new Series())` to switch, `setHistory(rows, now)` to merge completed bars and `push(tick)` for incremental prices. A confirmed minute wins over late ticks. The default display uses two decimal places. `setTimeframe(1 | 5)` derives bars locally. The container resizes automatically, or call `resize(width, height)` in CSS pixels.

Pass `theme` as an optional second-argument property to `createChart` to override individual colors or the Canvas font. Each chart merges its overrides with the exported `defaultTheme`. The [theme definition](src/render/theme.ts) lists the available fields.

The optional `onChange(view)` callback supplies the current frame, selection, hover and series for host controls. Treat the view as read-only. Use `select(time)`, `select()` to clear, `pan(pixels)`, `zoom(factor)`, `latest()` and `focus()` for custom controls. Direct series changes require `refresh()`. Destroy the chart and stop host-owned feed work separately.

For custom feeds, mark the affected interval with `series.mark(from, until)` and call `recovery.queue(now)` after reconnect. Construct `Recovery` with the series, an asynchronous history reader over [from, until), and a refresh callback. Call `poll(now)` as the clock advances and `stop()` on teardown. See [the live adapter](demo/live.js) and [synthetic replay](demo/replay.js).

## Live mode and hosting

Use a private server environment with `LIVE_ENABLED=true` and `TWELVE_DATA_API_KEY` supplied by a secret store. Run `npm run demo`. Use the exact localhost origin above or set `PUBLIC_ORIGIN` to the browser origin. For a private local environment file, run `npm run build` followed by `node --env-file=.env server/start.mjs`. Never commit credentials. Defaults are BTC/USD and Binance. Confirm the same venue for both APIs before changing `FEED_SYMBOL` and `FEED_EXCHANGE`.

The production build runs `npm ci && npm run build` and starts with `npm start`. The server listens on the platform PORT, default 3000. For hosted live use, configure HTTPS, WebSocket upgrades, exact PUBLIC_ORIGIN and LIVE_ACCESS_HASH (the SHA-256 hex digest of a separate random owner access code). Use Live feed to sign in for eight hours, Replay to switch back, and Sign out to revoke the session. Authorized viewers can inspect received prices. Keep the code private. Anonymous visitors get synthetic replay.

## Repository map

| Path                         | Responsibility                                    |
| ---------------------------- | ------------------------------------------------- |
| [src/index.ts](src/index.ts) | Embedding, viewport and input lifecycle           |
| [src/core](src/core)         | Minute store, aggregation, revisions and bounds   |
| [src/scales](src/scales)     | Coordinate mapping and axis intervals             |
| [src/render](src/render)     | Canvas drawing and display formatting             |
| [src/feed](src/feed)         | Clock-driven repair scheduling                    |
| [demo](demo)                 | Host UI, inspector and interchangeable sources    |
| [server](server)             | Static assets and optional same-origin feed relay |
| [tests](tests)               | Deterministic model and recovery checks           |
