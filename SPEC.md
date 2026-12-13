# Twelve Data charting library

**Scope** · Hackathon release, 13 December 2026. This document defines acceptance tests for the build. Results are pending. All market times below use UTC. Submission times use Dubai time.

Build a reusable vanilla TypeScript library with a Canvas renderer. A developer can embed it in a plain web page, supply a series and stream updates. A viewer can answer two questions while keeping the surrounding chart in view.

1. Which minute produced the low in this five-minute candle?
2. Which price changed after a feed interruption, by how much, and why?

## Product choices

The demo follows one instrument at a time, initially BTC/USD if both feeds cover the same venue. Support 1m and 5m candlesticks. One-minute records drive both views, inspection and recovery. A separate five-minute request would allow the parent and its detail to disagree.

TradingView uses lower intervals for backtesting. Highcharts documents grouping and drilldown. Here a viewer selects one bar and keeps the surrounding interval visible. Lightweight Charts and uPlot support missing samples. A partially observed candle may already look plausible, so preserve what the viewer saw and explain subsequent corrections. Percentage comparison and a general drawing suite are outside this release.

[Bar Magnifier](https://www.tradingview.com/blog/en/accurate-backtesting-with-bar-magnifier-31746/) · [Highcharts grouping](https://www.highcharts.com/docs/stock/data-grouping) · [Drilldown](https://www.highcharts.com/docs/chart-concepts/drilldown) · [Whitespace data](https://tradingview.github.io/lightweight-charts/examples/data/whitespace) · [uPlot](https://github.com/leeoniya/uPlot/blob/master/docs/README.md) · [amCharts comparison](https://docs.amcharts.com/v5/charts/stock/percent-mode/) · [ECharts interaction components](https://echarts.apache.org/en/js/vendors/echarts/types/src/component/) · [D3 time scales](https://d3js.org/d3-scale/time)

## Library boundaries and developer experience

| ID | Acceptance criterion |
| --- | --- |
| API-1 | A plain JavaScript host and a TypeScript host can each initialize a chart in a supplied container, set the instrument and 1m history, push incremental prices and recovery events, change timeframe, resize and destroy through documented public operations. Ship browser-loadable JavaScript and matching types. A consumer supplies its own feed without importing demo internals. |
| API-2 | From a clean checkout with documented prerequisites, one documented command launches synthetic replay without credentials. A developer with the README can render sample history and push an update in a blank HTML page in five minutes. Time the attempt and record any assistance. |
| API-3 | State and candle calculations, time and price scales, Canvas rendering, browser input and feed adapters have separate responsibilities. Aggregation, recovery and coordinate mapping run with a controlled clock and no DOM, network or Canvas. No frontend framework or charting library. |
| API-4 | Two instances coexist in separate containers. Destroy one twice during a repair. Its listeners, resize observers, frame requests, timers and owned subscriptions stop. Cancel or discard pending work. Its sibling and host-owned connections continue. Recreate it 20 times and confirm owned resource counts return to baseline. |

## Candle and scale rules

| ID | Acceptance criterion |
| --- | --- |
| DATA-1 | Normalize provider times to UTC epoch milliseconds at the adapter boundary. Key records by instrument, venue and minute start. Each interval includes its start and excludes its end. A tick exactly at 10:05:00 starts a new minute and five-minute group. Reject invalid timestamps, non-finite prices, inconsistent OHLC and wrong-series events without mutating valid records. |
| DATA-2 | Subscribe first, buffer prices during the initial history load, normalize completed 1m rows into ascending order and merge by key. An overlapping completed history row takes precedence. Keep newer ticks. Joining mid-minute marks partial coverage until checked against closed history. A failed history load leaves streaming usable and exposes a retry. |
| DATA-3 | Earliest and latest event times determine open and close. Take high and low across observations. Deduplicate identical observations before tie-breaking. For distinct prices at one timestamp, use arrival order provisionally. A late tick can revise its own provisional minute without moving the live edge backwards. Confirmed history takes precedence over late ticks. |
| DATA-4 | Group UTC minutes starting at multiples of five. Take the first available open, maximum high, minimum low and last available close. Preserve each slot’s coverage. With no observations leave the interval empty. With missing elapsed minutes label the parent incomplete. Future slots are upcoming. Recompute affected parents and open detail together when records change. |
| DATA-5 | Switching 1m ↔ 5m and opening detail issue zero feed requests. Keep the selected timestamp in its containing interval, or preserve the viewport time anchor when browsing. Equal elapsed intervals occupy equal widths, including gaps. Price bounds use visible values with padding. Empty and flat series have stable finite axes. Time and price round trips land within one CSS pixel at normal and high pixel densities. |

## Desktop, mobile and accessible inspection

| ID | Acceptance criterion |
| --- | --- |
| UX-1 | Drag to pan and use wheel or trackpad to zoom about the pointer. Hover shows a crosshair, UTC interval and open, high, low and close. Click a 5m column to pin it. Hovering elsewhere leaves the pinned detail intact. Clicking another updates the same detail. |
| UX-2 | Keep the main 5m chart visible above five equally spaced 1m slots on one shared detail price scale. For 10:00–10:05, label 10:00 through 10:04. Selecting a slot exposes its exact OHLC or explains its absence. In a fixture with a unique low at 10:02, the viewer can identify that minute and price without leaving 5m. |
| UX-3 | On a phone, swipe to pan, pinch to zoom and tap anywhere in the time column to inspect. A completed swipe or pinch never pins a new candle. Detail fits below the chart at 360 CSS pixels wide without horizontal page scroll. Previous and Next step through minutes. Provide single-tap pan and zoom alternatives and preserve page scrolling outside the chart. |
| UX-4 | Keyboard focus is visible. Arrow keys navigate candles, Enter selects, and Escape closes detail and restores chart focus. Provide keyboard access to minute navigation, timeframe, pan, zoom and Return to live. Make selected values and status available as accessible text. Color alone never conveys a repair or missing interval. |
| UX-5 | While browsing history, a live tick, repair or resize preserves the selected time and viewing position. Closing detail retains zoom and position. Return to live restores following the latest candle. A repair never opens detail or moves focus by itself. |

## Approved interface revision · MinuteLens V2

The desktop and mobile mockups establish the visual hierarchy. Every displayed value, timestamp, extreme and revision comes from the selected series. The synthetic BTC/USD demo and the small model fixture in REC-4 use different price ranges.

| ID | Acceptance criterion |
| --- | --- |
| UI-1 | A white, full-width workspace uses a black wordmark, neutral text, hairline dividers and no card shadows. Use Geist Sans for controls and Geist Mono for aligned figures. The toolbar has at least 24 px horizontal desktop insets, 12 px mobile insets and clear space between instrument, interval and playback groups. Show the latest price separately from the inspected OHLC values. Underline the active interval. |
| UI-2 | Both plots use faint neutral gridlines (#f1f1f1 or lighter), readable grey axes and the same green and red candle palette. A grey band and dark time label mark the pinned selection. A dashed guide follows the pointer. Amber identifies interrupted or revised data alongside a text explanation. Consumers can override renderer colors and typography per chart. |
| UI-3 | On desktop, show the five-minute breakdown beside the selected minute’s details. On phones stack them in reading order. Label the highest and lowest available prices at their corresponding minutes, choosing the first occurrence for ties. Keep empty and future slots distinct. A tap on a mini candle or its time selects that minute. Closing the inspector expands the main chart. |
| UI-4 | For revised minutes, show a semantic table with Field, Observed, Recovered and Change columns. Emphasize only changed rows with bold text and a faint amber fill. In the BTC/USD replay the 10:03 high moves from 85,950.00 to 86,125.00 (+175.00). Unchanged fields show an em dash. The 10:02 low is 85,220.00. Other states show available values and their coverage explanation without inventing a prior price. |
| UI-5 | Verify replay, keyboard and pointer selection, minute navigation, timeframe, pan, zoom, closing and reopening, and viewport changes. At 360 and 390 CSS pixels all four table columns fit and controls remain accessible. Check a public HTTPS replay from a clean browser after deployment. |

## Reconnect and revision history

**REC-1 · Detect and resume.** Record observed connection loss through successful symbol resubscription. Include upstream feed failures even when the browser remains connected to the adapter. A quiet feed alone supplies no outage evidence. Mark each overlapping minute potentially partial. Keep observed values and leave empty minutes blank. Retry transient disconnects with capped backoff and one active subscription. Stop automatic retries on invalid credentials and report a safe error.

**REC-2 · Repair asynchronously.** Resume ticks immediately. Request completed affected minutes in batches on resubscription. Queue the still-open minute until close. Include partial startup coverage. For missing rows retry around 30, 60 and 120 seconds after the later of close or resubscription, coalescing ranges and respecting rate limits. After exhaustion retain the evidence and mark history unavailable. Do not infer a flat price or a market closure. A subsequent valid history response may resolve it. [Provider delay guidance](https://support.twelvedata.com/en/articles/5203307-data-delays) · [History ranges](https://support.twelvedata.com/en/articles/5214728-getting-historical-data)

**REC-3 · Explain the result.** Preserve the observed OHLC immediately before replacement. Compare at instrument precision. Expose each changed field, before and after values, signed difference and reason. A repeated identical repair preserves the original comparison and creates no second revision. Distinguish the connection status from the per-minute result.

| Evidence | Expected message |
| --- | --- |
| Connection lost | Feed disconnected |
| Resubscribed with checks pending | Live · Checking earlier prices |
| Observed candle differs from completed history | Revised, with changed values |
| Observed values match history | Confirmed |
| History supplies an empty slot | Filled from history |
| Retry budget exhausted without a row | History unavailable, preserving any partial values |
| Slot has yet to start | Upcoming |

**REC-4 · Repeatable acceptance scenario.** Use synthetic prices. Disconnect at 10:03:40 and resubscribe at 10:04:12. Flag 10:03 and 10:04. At reconnect only 10:03 is eligible for closed history. Initially omit its row. On retry revise the high from 101.20 to 101.85 (+0.65). Set the other four highs below 101.20 so the parent high also changes. Keep 10:04 pending until it closes, then confirm it. The viewer can identify the minute, field, amount and reason from the selected 5m candle. Repeat with an empty slot, a matching row and an exhausted retry budget.

**REC-5 · Isolate sessions.** Switch from live to replay with a repair in flight. Late responses, timers and socket events from the old session have no effect on the new session. Replaying the same inputs twice produces identical bars and revision records.

## Performance, robustness and evidence

- **PERF-1** — Target p95 of at most 33 ms from browser receipt to completion of the Canvas draw containing the update. Test with 5,000 loaded minutes on a named 60 Hz device in a foreground tab, following the live edge and during pans with the updating bar visible. Collect at least 100 visible updates per run at roughly one per second. Report browser, device, sample count and p95 separately for each run. Exclude provider transit and physical screen presentation from this metric.
- **PERF-2** — Process all relevant prices and schedule at most one redraw per animation frame. A burst with an intermediate spike retains that high. Draw only visible bars and selected detail. Verify no continuous redraw while idle, no blank frames or layout jumps during resize, and correct selection after orientation changes.
- **PERF-3** — Bound history, pending work and revision retention. Use a rolling 5,000-minute demo window. Release old detail when its source expires and explain expiry. Coalesce buffered observations by minute while retaining extrema and event ordering. After background suspension, reconcile elapsed coverage and resume without replaying an unbounded queue.
- **TEST-1** — Exercise model cases with controlled time and synthetic events. Check interactions on desktop Chrome and a touch phone, recording browser and viewport. Ask a viewer without narration to locate the low and explain the revised high. Record both answers, integration time, cleanup evidence and latency results before claiming acceptance.

## Hosted Live and Replay access

- **LIVE-1** — Anonymous visits start in synthetic replay. Live requires a separate owner passphrase on the hosted demo. After successful sign-in, open real BTC/USD history and streaming automatically. Switch back to Replay without reloading. Cancel the previous feed and discard late events. Provide sign-out.
- **LIVE-2** — Enforce server authorization for both history and WebSocket upgrades. Use a secure, HTTP-only, same-site session cookie, expire it after eight hours and close associated sockets on logout. Keep the feed key exclusively in server runtime secrets. Verify denial anonymously and validate history, ticks, switching and logout with an authorized session.
- **LIVE-3** — Show connecting, disconnected or unavailable status accurately. Keep Replay accessible during upstream failure. Public live sharing requires separate display authorization.

## Deployment and data access

**Proposed deployment default.** Serve the compiled demo and a small server-side feed adapter from one HTTPS origin on a host supporting persistent outbound and inbound WebSockets. The library itself has no provider credentials or hosting dependency. The public URL opens keyless synthetic replay. Enable hosted live data only within confirmed event permissions and credits. If public distribution is restricted, record the entitled live session locally and publish replay. Keep the two modes explicitly labeled.

| Proposed runtime variable | Requirement and owner |
| --- | --- |
| `TWELVE_DATA_API_KEY` | Only required secret for live mode. Supply via server runtime secrets or an ignored local environment file. The dashboard login and password are unnecessary for the app. |
| `FEED_SYMBOL` | Optional server setting, default BTC/USD. Allow one verified instrument. |
| `FEED_EXCHANGE` | Set if needed to select the same supported venue on history and streaming. Verify actual instrument identity before enabling live. |
| `LIVE_ENABLED` | Server switch, default false. Require credentials and approved display scope before enabling. |
| `LIVE_ACCESS_HASH` | SHA-256 digest of a generated owner passphrase, required for hosted live mode. |
| `PUBLIC_ORIGIN` | Exact allowed HTTPS demo origin for hosted browser connections. Set after obtaining the host URL. Origin checks supplement request limits. |
| `PORT` | Use the host-provided listening port when supplied. |

**DEP-1 · Provider preflight.** Verify the event key can fetch UTC 1m OHLC via Twelve Data’s time-series API and successfully subscribe and receive price events via its quotes WebSocket for the same market. Check expiration, API and stream quotas, actual closed-row delay, public display and recording rights, and attribution. If BTC/USD fails, verify another active crypto pair before switching. [WebSocket contract](https://twelvedata.com/docs/websocket/websocket-getting-started) · [Usage](https://support.twelvedata.com/en/articles/5332349-commercial-and-personal-usage) · [Attribution](https://support.twelvedata.com/en/articles/12647398-attribution-rules)

**DEP-2 · Protect access.** Keep keys out of client assets, browser requests, source maps, logs, error bodies, recordings, transcripts and Git. Validate origin, allowlist the instrument and intervals, cap request ranges and rate-limit clients. Share upstream subscriptions across viewers within quota. Reject arbitrary proxy destinations. Keep raw series in instance memory and expose only the selected readout in accessible text. Browser recipients can inspect data delivered to them.

**DEP-3 · Smoke test.** Open the HTTPS URL in a fresh signed-out browser and on mobile. Verify replay works without credentials, survives reload and identifies itself throughout. Verify missing credentials disable live safely. Where enabled, confirm secure streaming, reconnect and recovery through the deployed adapter. Inspect browser traffic and artifacts for secrets. Replay is accessible without signing in.

## Two-minute demo and submission

| Time | Evidence |
| --- | --- |
| 0:00–0:40 | Real history and an actual live update. Pan, switch to 5m and inspect one completed candle. |
| 0:40–1:35 | Clearly labeled accelerated synthetic replay of REC-4. Drive the same library with timestamped prices, connection events and delayed history responses. |
| 1:35–2:00 | Show host integration, cleanup and why aggregation, inspection and recovery share one source. |

For 13 December 2026, publish the project by **7:30 pm Dubai time**. Complete the submission form by **8:30 pm Dubai time**. Prepare the email address, public GitHub repository, public HTTPS project URL, two-minute video link and AI transcript requested by the form. Inspect submission materials for credentials before sharing.

[Official task](https://github.com/mnvx/hackathon-frontend) · [Organizer deadline update](https://aiengineering-nr92464.slack.com/archives/C0CSJ7QPE1W/p1797162755326029) · [Submission form](https://forms.gle/16wB34muQrE2aFa59)
