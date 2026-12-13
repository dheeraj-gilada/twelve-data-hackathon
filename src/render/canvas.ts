import {
  bucket,
  minute,
  type Candle,
  type Frame,
  Series,
} from "../core/series.js";
import { scale, stepFor, clamp } from "../scales/scale.js";
const formatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const price = (p: number) => formatter.format(p);
export const time = (t: number) => new Date(t).toISOString().slice(11, 16);
export function surface(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = window.devicePixelRatio || 1;
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(h * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = "left";
  ctx.font = "12px Inter, sans-serif";
  ctx.textBaseline = "middle";
  return { ctx, w, h };
}
export function candle(
  ctx: CanvasRenderingContext2D,
  b: Candle,
  x: number,
  y: (n: number) => number,
  width: number,
) {
  ctx.fillStyle = b.close >= b.open ? "#009b80" : "#e4525b";
  ctx.fillRect(
    Math.round(x),
    y(b.high),
    width > 16 ? 2 : 1,
    Math.max(1, y(b.low) - y(b.high)),
  );
  ctx.fillRect(
    Math.round(x - width / 2),
    Math.min(y(b.open), y(b.close)),
    width,
    Math.max(1, Math.abs(y(b.open) - y(b.close))),
  );
}
export const margin = 86;
export type View = {
  series: Series;
  frame: Frame;
  right: number;
  spacing: number;
  selected?: number;
  hover?: number;
  cursorY?: number;
};
export function draw(canvas: HTMLCanvasElement, v: View) {
  const { ctx, w, h } = surface(canvas);
  const width = w - margin,
    height = h - 34;
  if (width < 20 || height < 20) return;
  const { series, frame, right, spacing, selected, hover } = v;
  const step = frame * minute;
  const x = scale(right - (width * step) / spacing, right, width).pixel;
  const bars: Candle[] = [];
  for (
    let t = bucket(right, frame);
    t >= right - (width / spacing + 1) * step;
    t -= step
  ) {
    const b = series.bar(t, frame);
    if (b) bars.push(b);
  }
  const low = bars.length ? Math.min(...bars.map((b) => b.low)) : 0;
  const high = bars.length ? Math.max(...bars.map((b) => b.high)) : 1;
  const pad = (high - low) * 0.12 || Math.max(1, Math.abs(high) * 0.001);
  const domain = scale(high + pad, low - pad, height),
    y = domain.pixel;
  const unit = stepFor(high - low + 2 * pad, height / 54);
  ctx.fillStyle = "#687389";
  for (let i = 0; i < 40; i++) {
    const p = (Math.ceil((low - pad) / unit) + i) * unit;
    if (p > high + pad) break;
    ctx.fillStyle = "#edf0f5";
    ctx.fillRect(0, Math.round(y(p)), width, 1);
    if (
      bars.length &&
      x(bars[0].time) >= 0 &&
      Math.abs(y(bars[0].close) - y(p)) < 19
    )
      continue;
    if (v.cursorY !== undefined && Math.abs(v.cursorY - y(p)) < 19) continue;
    ctx.fillStyle = "#657186";
    ctx.fillText(price(p), width + 9, y(p));
  }
  const stride =
    ([1, 2, 5, 10, 15, 30, 60, 120, 240, 720, 1440].find(
      (n) => (n * spacing) / frame >= 88,
    ) ?? 1440) * minute;
  ctx.textAlign = "center";
  for (let t = Math.floor(right / stride) * stride; x(t) >= 0; t -= stride) {
    const pos = x(t + step / 2);
    ctx.fillStyle = "#f1f3f7";
    ctx.fillRect(Math.round(pos), 0, 1, height);
    ctx.fillStyle = "#687389";
    if (
      pos > 21 &&
      pos < width - 18 &&
      Math.abs(pos - x((hover ?? selected ?? -1) + step / 2)) > 54
    )
      ctx.fillText(time(t), pos, height + 18);
  }
  ctx.fillText("UTC", width + margin / 2, height + 18);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  if (selected !== undefined) {
    ctx.fillStyle = "#eeecff";
    ctx.fillRect(x(selected), 0, spacing, height);
  }
  for (const b of bars) {
    const mid = x(b.time + step / 2);
    candle(ctx, b, mid, y, Math.max(2, Math.floor(spacing * 0.69)));
    const entries = frame === 5 ? series.slots(b.time) : [series.get(b.time)];
    if (
      entries.some(
        (e) =>
          e?.state === "Revised" ||
          e?.state === "Checking" ||
          e?.state === "Filled from history" ||
          e?.state === "History unavailable",
      )
    ) {
      ctx.fillStyle = "#6647d8";
      ctx.beginPath();
      ctx.arc(mid, y(b.high) - 11, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function guide(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    color: string,
  ) {
    ctx.strokeStyle = color;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  const last = series.bar(bucket(series.latest, frame), frame);
  const color = last && last.close < last.open ? "#d94652" : "#008874";
  if (last && x(last.time) < width && x(last.time) >= 0)
    guide(0, y(last.close), width, y(last.close), color);
  const active = hover ?? selected;
  if (active !== undefined)
    guide(
      x(active + step / 2),
      0,
      x(active + step / 2),
      height,
      hover ? "#69738a" : "#7863df",
    );
  if (v.cursorY !== undefined) guide(0, v.cursorY, width, v.cursorY, "#69738a");
  ctx.restore();
  function label(
    s: string,
    left: number,
    top: number,
    size: number,
    fill: string,
  ) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(left, top, size, 23, 4);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.fillText(s, left + size / 2, top + 12);
  }
  if (last && x(last.time) < width && x(last.time) >= 0)
    label(price(last.close), width, y(last.close) - 11, 81, color);
  if (
    active !== undefined &&
    x(active + step / 2) >= 0 &&
    x(active + step / 2) < width
  )
    label(
      time(active),
      clamp(x(active + step / 2) - 27, 0, width - 54),
      height + 6,
      54,
      hover ? "#344059" : "#6346cf",
    );
  if (v.cursorY !== undefined)
    label(price(domain.value(v.cursorY)), width, v.cursorY - 11, 81, "#344059");
  if (!bars.length) {
    ctx.fillStyle = "#626d84";
    ctx.fillText("No candles in view", width / 2, height / 2);
  }
}
