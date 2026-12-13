import { bucket, minute, Series, Recovery } from "/dist/index.js";
export function live(chart, report, onExpired) {
  const series = new Series(),
    abort = new AbortController();
  chart.setSeries(series);
  let socket,
    retry,
    attempts = 0,
    down,
    stopped = false,
    loaded = false,
    loading = false,
    failed = false,
    ready = false,
    denied = false;
  async function history(from, until) {
    const response = await fetch("/history?from=" + from + "&until=" + until, {
      signal: abort.signal,
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  function update() {
    if (stopped) return;
    report(
      Date.now(),
      denied
        ? "Subscription unavailable"
        : !ready
          ? down
            ? "Feed disconnected"
            : "Connecting…"
          : failed
            ? "History unavailable · Retrying"
            : series.pending().length
              ? "Live · Checking earlier prices"
              : "Live",
    );
  }
  const recovery = new Recovery(series, history, update);
  async function load() {
    if (loaded || loading || !ready) return;
    loading = true;
    const now = bucket(Date.now());
    try {
      const rows = await history(now - 5000 * minute, now);
      if (stopped) return;
      if (!rows.length) throw Error();
      series.history(rows, now);
      const last = Math.max(...rows.map((r) => r.time));
      if (Number.isFinite(last) && last + minute < now)
        series.mark(last + minute, now);
      recovery.queue(Date.now());
      loaded = true;
      failed = false;
    } catch {
      failed = true;
    } finally {
      loading = false;
      update();
    }
  }
  function connect() {
    socket = new WebSocket(
      new URL("/stream", location.href.replace(/^http/, "ws")),
    );
    socket.onmessage = (e) => {
      if (stopped) return;
      const msg = JSON.parse(e.data);
      if (msg.event === "ready") {
        const now = Date.now();
        series.mark(down ?? now, now + 1);
        ready = true;
        attempts = 0;
        down = undefined;
        recovery.queue(now);
        load();
        update();
      } else if (msg.event === "denied") {
        denied = true;
        update();
      } else if (msg.event === "price") {
        series.tick(msg);
        chart.refresh();
      }
    };
    socket.onclose = (event) => {
      if (!stopped && event.code === 4001) {
        onExpired();
        return;
      }
      if (stopped || denied) return;
      ready = false;
      down ??= Date.now();
      update();
      retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** attempts++));
    };
  }
  connect();
  const check = setInterval(() => {
    if (ready) recovery.poll(Date.now());
  }, 1000);
  const reload = setInterval(load, 15000);
  let hiddenAt;
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > minute && ready) {
        series.mark(hiddenAt, Date.now());
        recovery.queue(Date.now());
        update();
      }
    },
    { signal: abort.signal },
  );
  return () => {
    stopped = true;
    abort.abort();
    recovery.stop();
    clearInterval(check);
    clearInterval(reload);
    clearTimeout(retry);
    socket.close();
  };
}
