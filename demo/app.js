import { createChart, fields, minute, bucket } from "/dist/index.js";
import { price, time } from "/dist/render/canvas.js";
import { comparison, drawMinutes } from "./inspector.js";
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
function prices(bar) {
  if (!bar) return "No price data";
  return fields
    .map(
      (k) =>
        "<span><small>" +
        k[0].toUpperCase() +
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
  active = Math.max(0, Math.min(active, entries.length - 1));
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
  el("state").classList.toggle(
    "alert",
    [
      "Checking",
      "Revised",
      "Filled from history",
      "History unavailable",
    ].includes(state),
  );
  const values = el("values");
  const table = comparison(bar, entry?.before);
  if (values.innerHTML !== table) values.innerHTML = table;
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
      reason.textContent = "Feed interrupted at 10:03:40 UTC.";
  }
  el("slots").style.gridTemplateColumns = "repeat(" + frame + ",1fr)";
  drawMinutes(el("mini"), slots, entries, t, now, active);
}
el("mini").onclick = (e) => {
  const width = Number(e.currentTarget.dataset.plotWidth);
  const visible = slots.filter((b) => !b.hidden);
  if (e.offsetX >= 0 && e.offsetX < width)
    visible[Math.floor((e.offsetX / width) * visible.length)].click();
};
const chart = createChart(el("plot"), {
  onExpire() {
    expired = true;
  },
  onChange(v) {
    const t = v.hover ?? v.selected ?? bucket(v.series.latest, v.frame);
    el("ohlc").innerHTML = prices(v.series.bar(t, v.frame));
    const latest = v.series.bar(bucket(v.series.latest, v.frame), v.frame);
    el("last").textContent = latest ? price(latest.close) : "—";
    if (mode === "live") now = Date.now();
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
    ? config.exchange + " · Twelve Data"
    : "Synthetic replay";
  el("caption").hidden = !real;
  el("caption").innerHTML = real
    ? '<a href="https://twelvedata.com">Data provided by Twelve Data</a> · UTC'
    : "Synthetic prices · All times UTC";
  stop = real
    ? live(chart, report, expiredSession)
    : replay(chart, report, animate);
}
el("play").onclick = () => change("replay", true);
function expiredSession() {
  config.authorized = false;
  el("logout").hidden = true;
  change("replay");
  el("problem").textContent = "Session ended. Enter your access code again.";
  el("access").showModal();
}
function startLive() {
  config.authorized = true;
  el("logout").hidden = !config.privateLive;
  change("live");
}
el("switch").onclick = async () => {
  if (mode === "live") return change("replay");
  if (config.privateLive) {
    const response = await fetch("/config");
    if (!(await response.json()).authorized) {
      el("problem").textContent = "";
      el("access").showModal();
      return;
    }
  }
  startLive();
};
el("cancel").onclick = () => el("access").close();
el("access").onclose = () => el("login").reset();
el("login").onsubmit = async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    const response = await fetch("/session", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: el("pass").value.trim(),
    });
    if (!response.ok) {
      el("problem").textContent =
        response.status === 401
          ? "Access code incorrect."
          : "Live access unavailable. Try again later.";
      return;
    }
    el("access").close();
    startLive();
  } catch {
    el("problem").textContent = "Connection failed. Try again.";
  } finally {
    button.disabled = false;
  }
};
el("logout").onclick = async () => {
  if (mode === "live") change("replay");
  const response = await fetch("/session", { method: "DELETE" }).catch(
    () => null,
  );
  if (!response?.ok) {
    el("status").textContent = "Sign out failed. Try again.";
    return;
  }
  config.authorized = false;
  el("logout").hidden = true;
  change("replay");
};
el("prev").onclick = () => {
  active = Math.max(0, active - 1);
  chart.refresh();
};
el("next").onclick = () => {
  active = Math.min(4, active + 1);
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
document.fonts.ready.then(chart.refresh);
fetch("/config")
  .then((r) => r.json())
  .then((c) => {
    config = c;
    el("switch").hidden = !c.live;
    if (c.authorized) startLive();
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
