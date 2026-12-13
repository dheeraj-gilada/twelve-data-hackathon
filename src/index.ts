import {
  bucket,
  minute,
  Series,
  type Frame,
  type Candle,
  type Tick,
} from "./core/series.js";
import { draw, margin, type View } from "./render/canvas.js";
import { clamp } from "./scales/scale.js";
export * from "./core/series.js";
export { Recovery } from "./feed/recovery.js";
import { defaultTheme, type ChartTheme } from "./render/theme.js";
export { defaultTheme, type ChartTheme };
export function createChart(
  host: HTMLElement,
  options: {
    theme?: Partial<ChartTheme>;
    onChange?: (view: View) => void;
    onExpire?: () => void;
  } = {},
) {
  const theme = { ...defaultTheme, ...options.theme };
  const canvas = document.createElement("canvas");
  canvas.style.cssText =
    "display:block;width:100%;height:100%;touch-action:none";
  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "Price chart. Arrow keys browse, Enter inspects, Escape closes, plus and minus zoom.",
  );
  host.append(canvas);
  const v: View = {
    series: new Series(),
    frame: 5,
    right: 0,
    spacing: host.clientWidth < 600 ? 11 : 13,
  };
  let following = true,
    disposed = false,
    request = 0;
  const width = () => Math.max(1, canvas.clientWidth - margin);
  const step = () => minute * v.frame;
  const at = (x: number) =>
    bucket(v.right - ((width() - x) * step()) / v.spacing, v.frame);
  const end = () => bucket(v.series.latest, v.frame) + step() * 3;
  function refresh() {
    if (disposed || request) return;
    request = requestAnimationFrame(() => {
      request = 0;
      if (following) v.right = end();
      if (
        v.selected !== undefined &&
        v.selected < bucket(v.series.start, v.frame)
      ) {
        v.selected = undefined;
        options.onExpire?.();
      }
      draw(canvas, v, theme);
      options.onChange?.(v);
    });
  }
  function select(t?: number) {
    if (t !== undefined && t > bucket(v.series.latest, v.frame)) return;
    v.selected = t === undefined ? undefined : bucket(t, v.frame);
    v.hover = v.cursorY = undefined;
    if (t !== undefined) {
      if (following) v.right = end();
      following = false;
    }
    refresh();
  }
  function bound() {
    v.right = clamp(
      v.right,
      Math.min(end(), v.series.start + (width() / v.spacing) * step()),
      end(),
    );
    following = v.right >= end() && v.selected === undefined;
    v.hover = v.cursorY = undefined;
    refresh();
  }
  function pan(px: number) {
    v.right += (px * step()) / v.spacing;
    bound();
  }
  function zoom(factor: number, x = width() / 2) {
    const old = v.spacing;
    v.spacing = clamp(old * factor, 4, 48);
    v.right += (width() - x) * step() * (1 / v.spacing - 1 / old);
    bound();
  }
  function setTimeframe(frame: Frame) {
    if (v.frame === frame) return;
    const anchor = v.selected ?? at(width() / 2);
    const distance = (v.right - anchor) / step();
    v.frame = frame;
    if (v.selected !== undefined) v.selected = bucket(anchor, frame);
    v.right = following ? end() : bucket(anchor, frame) + distance * step();
    bound();
  }
  const events = new AbortController();
  function listen<K extends keyof HTMLElementEventMap>(
    name: K,
    fn: (e: HTMLElementEventMap[K]) => void,
  ) {
    canvas.addEventListener(name, fn, {
      signal: events.signal,
      passive: false,
    });
  }
  const pointers = new Map<number, number>();
  let moved = false,
    startX = 0,
    startY = 0;
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.abs(a - b);
  };
  listen("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e.offsetX);
    startX = e.offsetX;
    startY = e.offsetY;
    moved = pointers.size > 1;
  });
  listen("pointermove", (e) => {
    const x = e.offsetX,
      previous = pointers.get(e.pointerId);
    if (previous === undefined) {
      if (e.pointerType === "mouse") {
        const inside = x < width() && e.offsetY < canvas.clientHeight - 34;
        v.hover = inside ? at(x) : undefined;
        v.cursorY = inside ? e.offsetY : undefined;
        refresh();
      }
      return;
    }
    if (!moved && Math.hypot(x - startX, e.offsetY - startY) < 5) return;
    moved = true;
    const old = distance();
    pointers.set(e.pointerId, x);
    if (pointers.size === 2 && old > 2)
      zoom(
        distance() / old,
        [...pointers.values()].reduce((a, b) => a + b) / 2,
      );
    else if (pointers.size === 1) pan(previous - x);
  });
  listen("pointerup", (e) => {
    if (pointers.delete(e.pointerId) && !moved && e.offsetX < width())
      select(at(e.offsetX));
  });
  listen("pointercancel", (e) => {
    pointers.delete(e.pointerId);
    moved = true;
  });
  listen("pointerleave", () => {
    v.hover = v.cursorY = undefined;
    refresh();
  });
  listen("wheel", (e) => {
    e.preventDefault();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) pan(e.deltaX);
    else zoom(Math.exp(-e.deltaY * 0.002), Math.min(width(), e.offsetX));
  });
  let focusTime = 0;
  listen("keydown", (e) => {
    if (e.key === "Escape") select();
    else if (e.key === "Enter")
      select(v.hover ?? v.selected ?? at(width() / 2));
    else if (e.key === "+" || e.key === "=") zoom(1.25);
    else if (e.key === "-") zoom(0.8);
    else if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      focusTime =
        (v.hover ?? v.selected ?? at(width() / 2)) +
        (e.key === "ArrowLeft" ? -1 : 1) * step();
      focusTime = clamp(
        focusTime,
        bucket(v.series.start, v.frame),
        bucket(v.series.latest, v.frame),
      );
      if (focusTime < at(0) || focusTime >= at(width())) {
        v.right = focusTime + (width() / v.spacing / 2) * step();
        bound();
      }
      v.hover = focusTime;
      v.cursorY = undefined;
      refresh();
    } else return;
    e.preventDefault();
  });
  const observer = new ResizeObserver(refresh);
  observer.observe(host);
  refresh();
  return {
    refresh,
    select,
    pan,
    zoom,
    setTimeframe,
    focus: () => canvas.focus(),
    setSeries(series: Series) {
      v.series = series;
      following = true;
      v.right = end();
      select();
    },
    setHistory(rows: Candle[], now = Date.now()) {
      v.series.history(rows, now);
      refresh();
    },
    push(tick: Tick) {
      v.series.tick(tick);
      refresh();
    },
    latest() {
      following = true;
      select();
    },
    resize(w: number, h: number) {
      host.style.width = w + "px";
      host.style.height = h + "px";
      refresh();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      events.abort();
      observer.disconnect();
      cancelAnimationFrame(request);
      canvas.remove();
      pointers.clear();
    },
  };
}
