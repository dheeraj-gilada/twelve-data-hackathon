import test from "node:test";
import assert from "node:assert/strict";
import { Series, minute, Recovery, bucket } from "../dist/index.js";
import { scale } from "../dist/scales/scale.js";
const t = Date.UTC(2026, 11, 13, 10);
const bar = (i, high = 101.2) => ({
  time: t + i * minute,
  open: 100,
  high,
  low: 99,
  close: 101,
});
test("UTC boundaries, gaps and history precedence", () => {
  const s = new Series();
  s.history([bar(4), bar(3), bar(1), bar(0), bar(5)], t + 5 * minute);
  assert.equal(s.slots(t)[2], undefined);
  assert.equal(s.get(t + 5 * minute), undefined);
  s.tick({ time: t + 5 * minute, price: 120 });
  s.tick({ time: t + 1, price: 110 });
  assert.equal(s.bar(t, 5).high, 101.2);
  assert.equal(s.bar(t + 5 * minute, 5).open, 120);
  assert.equal(bucket(t + 299999, 5), t);
});
test("late prices and identical repeats preserve tied close and extremes", () => {
  const s = new Series();
  for (const [offset, price] of [
    [20, 100],
    [20, 104],
    [20, 102],
    [20, 104],
    [1, 98],
    [9, 96],
  ])
    s.tick({ time: t + offset, price });
  assert.deepEqual(s.bar(t, 1), {
    time: t,
    open: 98,
    high: 104,
    low: 96,
    close: 102,
  });
});
test("interrupted minutes repair independently and idempotently", async () => {
  const s = new Series();
  for (const i of [3, 4])
    for (const price of [100, 99, 101.2, 101])
      s.tick({ time: t + i * minute, price });
  const now = t + 252000;
  s.mark(t + 220000, now);
  let calls = 0;
  const repair = new Recovery(
    s,
    async () => (++calls === 1 ? [] : [bar(3, 101.85), bar(4)]),
    () => {},
  );
  repair.queue(now);
  await repair.poll(now);
  assert.equal(s.pending().length, 2);
  await repair.poll(now + 30000);
  assert.equal(s.bar(t, 5).high, 101.85);
  assert.equal(s.get(t + 3 * minute).state, "Revised");
  assert.equal(s.pending().length, 1);
  await repair.poll(t + 300000);
  s.history([bar(3, 101.85)], t + 300000);
  assert.equal(s.get(t + 3 * minute).before.high, 101.2);
  assert.equal(s.get(t + 4 * minute).state, "Confirmed");
});
test("missing row remains unresolved until filled", async () => {
  const s = new Series();
  s.mark(t, t + minute);
  const recovery = new Recovery(
    s,
    async () => [],
    () => {},
  );
  recovery.queue(t + minute);
  for (const delay of [0, 30, 60, 120])
    await recovery.poll(t + minute + delay * 1000);
  assert.equal(s.get(t).state, "History unavailable");
  assert.equal(s.bar(t, 5), undefined);
  s.history([bar(0)], t + minute);
  assert.equal(s.get(t).state, "Filled from history");
});
test("stale repair cannot mutate a stopped session", async () => {
  const s = new Series();
  s.mark(t, t + minute);
  const recovery = new Recovery(
    s,
    async () => [bar(0)],
    () => assert.fail(),
  );
  recovery.queue(t + minute);
  const pending = recovery.poll(t + minute);
  recovery.stop();
  await pending;
  assert.equal(s.bar(t, 1), undefined);
});
test("bounds, invalid input and scale round trips", () => {
  const s = new Series();
  s.history([{ ...bar(0), low: 200 }], t + minute);
  assert.equal(s.get(t), undefined);
  s.history(
    Array.from({ length: 5001 }, (_, i) => bar(i)),
    t + 5001 * minute,
  );
  assert.equal(s.get(t), undefined);
  assert.ok(s.get(t + minute));
  for (const size of [360, 1440, 2880]) {
    const axis = scale(t, t + minute * 100, size);
    assert.equal(axis.value(axis.pixel(t + 12345)), t + 12345);
  }
});
