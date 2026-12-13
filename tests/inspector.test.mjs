import test from "node:test";
import assert from "node:assert/strict";
import { comparison } from "../demo/inspector.js";

const observed = { open: 85820, high: 85950, low: 85820, close: 85900 };

test("recovery highlights only revisions visible at price precision", () => {
  const result = comparison(
    { ...observed, high: 86125, close: 85900.001 },
    observed,
  );
  assert.equal(result.match(/class="changed"/g)?.length, 1);
  assert.match(
    result,
    /High<\/th><td>85,950.00<\/td><td>86,125.00<\/td><td>\+175.00/,
  );
  assert.equal(result.match(/—/g)?.length, 3);
});

test("signed corrections and unavailable prices stay distinct", () => {
  assert.match(comparison({ ...observed, low: 85819.25 }, observed), />-0.75</);
  assert.doesNotMatch(comparison(observed), /Recovered|Observed|Change/);
  assert.equal(comparison(undefined), "");
});
