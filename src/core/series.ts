export const minute = 60000;
export type Frame = 1 | 5;
export const bucket = (time: number, frame: Frame = 1) =>
  Math.floor(time / (minute * frame)) * minute * frame;
export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};
export type Tick = { time: number; price: number };
export type State =
  | "Observed"
  | "Checking"
  | "Confirmed"
  | "Revised"
  | "Filled from history"
  | "History unavailable";
export type Entry = {
  bar?: Candle;
  before?: Candle;
  state: State;
  first?: number;
  last?: number;
  seen?: Set<string>;
};
export const fields = ["open", "high", "low", "close"] as const;
export const validTime = (time: number) =>
  Number.isSafeInteger(time) && time > 0 && time < 8640000000000000;
export function valid(bar: Candle) {
  return (
    validTime(bar.time) &&
    bucket(bar.time) === bar.time &&
    fields.every(
      (k) => Number.isFinite(bar[k]) && bar[k] >= bar.low && bar[k] <= bar.high,
    )
  );
}
export function aggregate(rows: Candle[], time: number): Candle | undefined {
  if (!rows.length) return;
  return {
    time,
    open: rows[0].open,
    high: Math.max(...rows.map((b) => b.high)),
    low: Math.min(...rows.map((b) => b.low)),
    close: rows[rows.length - 1].close,
  };
}
export class Series {
  private rows = new Map<number, Entry>();
  private parents = new Map<number, Candle>();
  latest = 0;
  get start() {
    return this.latest - 4999 * minute;
  }
  get(t: number) {
    return this.rows.get(t);
  }
  bar(t: number, frame: Frame) {
    return frame === 1 ? this.get(t)?.bar : this.parents.get(t);
  }
  slots(t: number) {
    return Array.from({ length: 5 }, (_, i) => this.get(t + i * minute));
  }
  private save(t: number, e: Entry) {
    if (t < this.start) return;
    if (t > this.latest) {
      const old = this.latest;
      this.latest = t;
      for (
        let k = Math.max(old - 4999 * minute, this.start - 5000 * minute);
        old && k < this.start;
        k += minute
      ) {
        this.rows.delete(k);
        this.parents.delete(bucket(k, 5));
      }
    }
    this.rows.set(t, e);
    for (const parent of new Set(
      t === this.latest
        ? [bucket(t, 5), bucket(this.start, 5)]
        : [bucket(t, 5)],
    )) {
      const bars = this.slots(parent).flatMap((x) => (x?.bar ? [x.bar] : []));
      const bar = aggregate(bars, parent);
      if (bar) this.parents.set(parent, bar);
      else this.parents.delete(parent);
    }
  }
  tick({ time, price }: Tick) {
    if (!validTime(time) || !Number.isFinite(price)) return;
    const t = bucket(time);
    const e = this.get(t) ?? ({ state: "Observed" } as Entry);
    if (e.bar && !e.seen) return;
    const key = time + "/" + price;
    if (e.seen?.has(key)) return;
    if (!e.bar) {
      e.bar = { time: t, open: price, high: price, low: price, close: price };
      e.first = e.last = time;
      e.seen = new Set();
    }
    e.seen!.add(key);
    if (e.seen!.size > 4096) e.seen!.delete(e.seen!.values().next().value!);
    if (time < e.first!) {
      e.bar.open = price;
      e.first = time;
    }
    if (time >= e.last!) {
      e.bar.close = price;
      e.last = time;
    }
    e.bar.high = Math.max(e.bar.high, price);
    e.bar.low = Math.min(e.bar.low, price);
    this.save(t, e);
  }
  mark(from: number, to: number) {
    if (!validTime(from) || !validTime(to)) return;
    for (
      let t = Math.max(bucket(from), bucket(to - 1) - 4999 * minute);
      t < to;
      t += minute
    ) {
      const row = this.get(t);
      if (!row?.bar || row.seen) this.save(t, { ...row, state: "Checking" });
    }
  }
  pending() {
    return [...this.rows]
      .filter(([, v]) => v.state === "Checking")
      .map(([t]) => t);
  }
  expire(t: number) {
    const e = this.get(t);
    if (e?.state === "Checking") e.state = "History unavailable";
  }
  history(bars: Candle[], now: number) {
    for (const b of bars) {
      if (!valid(b) || b.time >= bucket(now)) continue;
      const e = this.get(b.time);
      if (e?.bar && !e.seen) continue;
      const repair =
        e?.state === "Checking" || e?.state === "History unavailable";
      const before = repair ? e?.bar : undefined;
      const changed =
        before && fields.some((k) => before[k].toFixed(2) !== b[k].toFixed(2));
      const state = changed
        ? "Revised"
        : repair && !before
          ? "Filled from history"
          : "Confirmed";
      this.save(b.time, {
        bar: { ...b },
        state,
        before: changed ? before : undefined,
      });
    }
  }
}
