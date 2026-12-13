import { fields, minute, defaultTheme } from "../dist/index.js";
import { candle, price, surface, time } from "../dist/render/canvas.js";
import { scale, stepFor } from "../dist/scales/scale.js";

export function comparison(bar, before) {
  if (!bar) return "";
  const head = before
    ? ["Field", "Observed", "Recovered", "Change"]
    : ["Field", "Price"];
  const rows = fields.map((key) => {
    const label = key[0].toUpperCase() + key.slice(1);
    const value = price(bar[key]);
    const diff = before
      ? Number(bar[key].toFixed(2)) - Number(before[key].toFixed(2))
      : 0;
    const delta = diff ? (diff > 0 ? "+" : "") + price(diff) : "—";
    const cells = before ? [price(before[key]), value, delta] : [value];
    return (
      '<tr class="' +
      (diff ? "changed" : "") +
      '"><th scope="row">' +
      label +
      "</th>" +
      cells.map((v) => "<td>" + v + "</td>").join("") +
      "</tr>"
    );
  });
  return (
    '<table aria-label="Minute prices"><thead><tr>' +
    head.map((v) => '<th scope="col">' + v + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.join("") +
    "</tbody></table>"
  );
}
export function drawMinutes(canvas, buttons, entries, start, now, active) {
  const { ctx, w, h } = surface(canvas);
  const axis = w < 480 ? 70 : 83;
  const width = w - axis;
  const size = width / entries.length;
  canvas.dataset.plotWidth = String(width);
  canvas.parentElement.style.setProperty("--axis", axis + "px");
  const bars = entries.flatMap((e) => (e?.bar ? [e.bar] : []));
  const low = Math.min(...bars.map((b) => b.low)),
    high = Math.max(...bars.map((b) => b.high));
  const padding = 24;
  const axisScale = scale(high, low, h - 2 * padding);
  const y = high === low ? () => h / 2 : (p) => padding + axisScale.pixel(p);
  ctx.fillStyle = defaultTheme.selection;
  ctx.fillRect(active * size, 0, size, h);
  ctx.font = w < 480 ? '10px "Geist Mono",monospace' : defaultTheme.font;
  if (bars.length) {
    const step = stepFor(high - low || 1, h / 34);
    const first = high === low ? low : Math.ceil(low / step) * step;
    for (let i = 0; i < 12 && first + i * step <= high; i++) {
      const p = first + i * step;
      const top = Math.round(y(p));
      ctx.fillStyle = defaultTheme.grid;
      ctx.fillRect(0, top, width, 1);
      ctx.fillStyle = defaultTheme.axis;
      ctx.fillText(price(p), width + 6, top);
    }
  }
  const highIndex = entries.findIndex((e) => e?.bar?.high === high);
  const lowIndex = entries.findIndex((e) => e?.bar?.low === low);
  ctx.textAlign = "center";
  buttons.forEach((button, i) => {
    button.hidden = i >= entries.length;
    if (button.hidden) return;
    const entry = entries[i],
      bar = entry?.bar;
    const stamp = start + i * minute;
    const missing = stamp > now ? "Upcoming" : "Missing";
    const tags = [];
    if (i === highIndex) tags.push("High");
    if (i === lowIndex) tags.push("Low");
    button.textContent = time(stamp);
    button.setAttribute(
      "aria-label",
      [time(stamp), entry?.state ?? missing, ...tags].join(" "),
    );
    button.className = active === i ? "chosen" : "";
    button.setAttribute("aria-pressed", String(active === i));
    const x = size * (i + 0.5);
    if (!bar) {
      ctx.fillStyle = defaultTheme.axis;
      ctx.fillText(missing, x, h / 2, size - 3);
      return;
    }
    candle(ctx, bar, x, y, Math.min(43, size * 0.39));
    if (entries.length === 1) return;
    ctx.fillStyle = defaultTheme.label;
    if (i === highIndex) ctx.fillText("High", x, y(high) - 13);
    if (i === lowIndex) ctx.fillText("Low", x, y(low) + 13);
  });
}
