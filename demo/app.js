import { createChart, fields, minute, bucket } from "/dist/index.js";
import { surface, candle, price, time } from "/dist/render/canvas.js";
import { scale } from "/dist/scales/scale.js";
import { replay, start } from "./replay.js";
import { live } from "./live.js";
const el = (id) => document.getElementById(id);
let config = {};
let now = start,
  mode = "replay",
  active = 3,
  previous,
  stop,
  expired = false;
function prices(bar, compact) {
  if (!bar) return "No price data";
  return fields
    .map(
      (k) =>
        "<span><small>" +
        (compact ? k[0].toUpperCase() : k[0].toUpperCase() + k.slice(1)) +
        "</small>" +
        price(bar[k]) +
        "</span>",
    )
    .join("");
}
const slots = Array.from({ length: 5 }, (_, i) => {
  const button = document.createElement("button");
  button.onclick = () => {
    active = i;
    chart.refresh();
  };
  el("slots").append(button);
  return button;
});
function inspect(v) {
  const { series, selected: t, frame } = v;
  const entries = frame === 5 ? series.slots(t) : [series.get(t)];
  if (previous !== t) {
    active = Math.max(
      0,
      entries.findIndex(
        (e) => e?.state === "Revised" || e?.state === "Checking",
      ),
    );
    if (mode === "replay" && t === start && frame === 5) active = 3;
    previous = t;
  }
  active = Math.min(active, entries.length - 1);
  const stamp = t + active * minute;
  const entry = entries[active];
  const bar = entry?.bar;
  const state =
    stamp > bucket(now) ? "Upcoming" : (entry?.state ?? "History unavailable");
  el("range").textContent = time(t) + " – " + time(t + frame * minute) + " UTC";
  const incomplete = entries.some(
    (e, i) =>
      t + i * minute < bucket(now) &&
      (!e?.bar || ["Checking", "History unavailable"].includes(e.state)),
  );
  el("coverage").textContent = incomplete
    ? "Incomplete"
    : t + frame * minute > now
      ? "Forming"
      : frame === 5
        ? "5 × 1m candles"
        : "1m candle";
  el("selected").textContent = time(stamp) + " UTC";
  el("state").textContent = state;
  el("values").innerHTML = bar ? prices(bar, false) : "";
  el("prev").disabled = active === 0;
  el("next").disabled = active === frame - 1;
  const reason = el("reason");
  reason.textContent =
    {
      Checking: "Partial coverage. Checking completed history when available.",
      "History unavailable":
        "Completed history is unavailable for this minute.",
      Upcoming: "This minute has yet to start.",
      "Filled from history": "History supplied this missing minute.",
      Confirmed: "Values from completed one-minute history.",
      Observed: "Prices observed on the stream.",
    }[state] ?? "";
  if (entry?.before && bar) {
    reason.textContent =
      "Completed history revised the observed prices after partial coverage.";
    if (mode === "replay")
      reason.textContent =
        "The feed disconnected at 10:03:40. History restored the missed high.";
    for (const k of fields) {
      const old = entry.before[k],
        diff = Number(bar[k].toFixed(2)) - Number(old.toFixed(2));
      if (!diff) continue;
      const line = document.createElement("strong");
      line.textContent =
        k[0].toUpperCase() +
        k.slice(1) +
        " " +
        price(old) +
        " → " +
        price(bar[k]) +
        " (" +
        (diff > 0 ? "+" : "") +
        price(diff) +
        ")";
      reason.prepend(line);
    }
  }
  const { ctx, w, h } = surface(el("mini"));
  const bars = entries.flatMap((e) => (e?.bar ? [e.bar] : []));
  const lo = Math.min(...bars.map((b) => b.low)),
    hi = Math.max(...bars.map((b) => b.high));
  const y = scale(hi, lo, h - 24).pixel;
  el("slots").style.gridTemplateColumns = "repeat(" + frame + ",1fr)";
  slots.forEach((button, i) => {
    button.hidden = i >= frame;
    if (button.hidden) return;
    const slot = entries[i],
      size = w / frame;
    button.textContent = time(t + i * minute);
    button.setAttribute(
      "aria-label",
      button.textContent +
        " " +
        (slot?.state ?? (t + i * minute > now ? "Upcoming" : "Missing")),
    );
    button.className = active === i ? "chosen" : "";
    button.setAttribute("aria-pressed", String(active === i));
    if (active === i) {
      ctx.fillStyle = "#f0edff";
      ctx.beginPath();
      ctx.roundRect(size * i, 0, size, h + 10, 8);
      ctx.fill();
    }
    const x = size * (i + 0.5);
    if (slot?.bar)
      candle(
        ctx,
        slot.bar,
        x,
        (n) => (hi === lo ? h / 2 : y(n) + 12),
        Math.min(24, size * 0.32),
      );
    else {
      ctx.textAlign = "center";
      ctx.fillStyle = "#5c667a";
      ctx.font = "10px Inter";
      ctx.fillText(t + i * minute > now ? "Upcoming" : "Missing", x, h / 2);
    }
  });
}
const chart = createChart(el("plot"), {
  onExpire() {
    expired = true;
  },
  onChange(v) {
    const t = v.hover ?? v.selected ?? bucket(v.series.latest, v.frame);
    el("ohlc").innerHTML = prices(v.series.bar(t, v.frame), true);
    el("one").setAttribute("aria-pressed", String(v.frame === 1));
    el("five").setAttribute("aria-pressed", String(v.frame === 5));
    el("detail").hidden = v.selected === undefined;
    el("hint").hidden = !el("detail").hidden;
    if (v.selected !== undefined) {
      expired = false;
      inspect(v);
    } else {
      previous = undefined;
      el("hint").textContent = expired
        ? "Selection expired from history."
        : "Select a candle to inspect " +
          (v.frame === 5 ? "its five minutes." : "its prices.");
    }
  },
});
function report(clock, message) {
  now = clock;
  el("status").textContent = message;
  chart.refresh();
}
function change(next, animate = false) {
  stop?.();
  previous = undefined;
  mode = next;
  const real = mode === "live";
  el("play").hidden = real;
  el("switch").textContent = real ? "Replay" : "Live feed";
  el("symbol").textContent = real ? config.symbol : "BTC/USD";
  el("source").textContent = real
    ? config.exchange + " · Live"
    : "Synthetic replay";
  el("caption").innerHTML = real
    ? '<a href="https://twelvedata.com">Data provided by Twelve Data</a> · UTC'
    : "Synthetic prices · All times UTC";
  stop = real ? live(chart, report) : replay(chart, report, animate);
}
el("play").onclick = () => change("replay", true);
el("switch").onclick = () => change(mode === "live" ? "replay" : "live");
el("prev").onclick = () => {
  active--;
  chart.refresh();
};
el("next").onclick = () => {
  active++;
  chart.refresh();
};
el("close").onclick = () => {
  chart.select();
  chart.focus();
};
el("latest").onclick = () => chart.latest();
el("left").onclick = () => chart.pan(-110);
el("right").onclick = () => chart.pan(110);
el("plus").onclick = () => chart.zoom(1.25);
el("minus").onclick = () => chart.zoom(0.8);
el("one").onclick = () => chart.setTimeframe(1);
el("five").onclick = () => chart.setTimeframe(5);
change("replay");
fetch("/config")
  .then((r) => r.json())
  .then((c) => {
    config = c;
    el("switch").hidden = !c.live;
  });
window.addEventListener(
  "pagehide",
  () => {
    stop();
    chart.destroy();
  },
  { once: true },
);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
