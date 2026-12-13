import { Series, minute, bucket, type Candle } from "../core/series.js";
export type History = (from: number, until: number) => Promise<Candle[]>;
export class Recovery {
  private due = new Map<number, { base: number; attempt: number }>();
  private busy = false;
  private stopped = false;
  constructor(
    private series: Series,
    private read: History,
    private change: () => void,
  ) {}
  stop() {
    this.stopped = true;
    this.due.clear();
  }
  queue(now: number) {
    for (const t of this.series.pending())
      this.due.set(t, { base: Math.max(now, t + minute), attempt: 0 });
  }
  async poll(now: number) {
    if (this.busy || this.stopped) return;
    const delays = [0, 30000, 60000, 120000];
    const times: number[] = [];
    for (const [t, item] of this.due) {
      if (t < this.series.start || this.series.get(t)?.state !== "Checking")
        this.due.delete(t);
      else if (now >= item.base + delays[item.attempt]) times.push(t);
    }
    if (!times.length) return;
    this.busy = true;
    const from = Math.min(...times),
      until = Math.min(bucket(now), Math.max(...times) + minute);
    try {
      const rows = await this.read(from, until);
      if (this.stopped) return;
      this.series.history(
        rows.filter((b) => b.time >= from && b.time < until),
        now,
      );
    } catch {
      /* A failed request consumes one bounded attempt. */
    } finally {
      this.busy = false;
    }
    if (this.stopped) return;
    for (const t of times) {
      const item = this.due.get(t);
      if (item && ++item.attempt >= delays.length) {
        this.series.expire(t);
        this.due.delete(t);
      }
    }
    this.change();
  }
}
