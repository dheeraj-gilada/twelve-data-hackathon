import { minute, Series, Recovery } from "/dist/index.js";
export const start = Date.UTC(2026, 11, 13, 10);
export function replay(chart, report, animate) {
  const series = new Series();

  let seed = 77;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const anchors = [
    84200, 84450, 84100, 84900, 84600, 85200, 84800, 85400, 85000, 85100, 84600,
    85000, 84740, 85200, 85600, 85200, 85580, 85300, 85900, 85700, 85900,
  ];
  let open = anchors[0];
  const history = [];
  for (let i = 0; i < 1000; i++) {
    const index = Math.floor(i / 50);
    const target =
      anchors[index] + ((anchors[index + 1] - anchors[index]) * (i % 50)) / 50;
    const close = open + (target - open) * 0.17 + (random() - 0.5) * 104;
    history.push({
      time: start + (i - 1000) * minute,
      open,
      close,
      high: Math.max(open, close) + random() * 48,
      low: Math.min(open, close) - random() * 48,
    });
    open = close;
  }
  series.history(history, start);
  const tick = (offset, price) =>
    series.tick({ time: start + offset * 1000, price });
  const initial = [
    [0, open],
    [22, 85920],
    [55, 85860],
    [60, 85860],
    [93, 85710],
    [112, 85740],
    [120, 85740],
    [130, 85220],
    [170, 85820],
    [180, 85820],
    [204, 85950],
    [215, 85900],
  ];
  for (const [sec, p] of initial) tick(sec, p);
  chart.setSeries(series);
  chart.setTimeframe(5);
  chart.select(start);
  let clock = start + 215000,
    stopped = false,
    timer;
  const recovery = new Recovery(
    series,
    async () =>
      [
        {
          time: start + 3 * minute,
          open: 85820,
          high: 86125,
          low: 85820,
          close: 85900,
        },
        {
          time: start + 4 * minute,
          open: 85900,
          high: 85970,
          low: 85880,
          close: 85945,
        },
      ].filter((b) => clock >= b.time + minute + 30000),
    chart.refresh,
  );
  const steps = [215, 220, 252, 270, 280, 295, 300, 330];
  async function advance() {
    for (const sec of steps) {
      if (stopped) return;
      clock = start + sec * 1000;
      if (sec === 220) series.mark(clock, clock + 1);
      if (sec === 252) {
        series.mark(start + 220000, clock);
        tick(252, 85900);
        recovery.queue(clock);
      }
      if (sec === 270) tick(sec, 85970);
      if (sec === 280) tick(sec, 85880);
      if (sec === 295) tick(sec, 85945);
      if (sec === 300) tick(sec, 85945);
      if (sec === 330) tick(sec, 86040);
      await recovery.poll(clock);
      if (stopped) return;
      if (sec === 330 && !animate) {
        series.history(
          [
            {
              time: start + 5 * minute,
              open: 85945,
              high: 86040,
              low: 85945,
              close: 86040,
            },
          ],
          start + 6 * minute,
        );
        let previous = 86040;
        for (let m = 6; m < 55; m++) {
          const close = previous + (random() - 0.52) * 112;
          series.history(
            [
              {
                time: start + m * minute,
                open: previous,
                close,
                high: Math.max(previous, close) + random() * 44,
                low: Math.min(previous, close) - random() * 44,
              },
            ],
            start + 55 * minute,
          );
          previous = close;
        }
        clock = start + 55 * minute;
        chart.latest();
        chart.select(start);
      }
      report(
        clock,
        sec === 220
          ? "Feed disconnected"
          : sec === 215
            ? "Streaming"
            : sec < 330
              ? "Checking earlier prices"
              : "",
      );
      chart.refresh();
      if (animate && sec !== 330)
        await new Promise((resolve) => {
          timer = setTimeout(resolve, 1400);
        });
    }
  }
  advance();
  return () => {
    stopped = true;
    clearTimeout(timer);
    recovery.stop();
  };
}
