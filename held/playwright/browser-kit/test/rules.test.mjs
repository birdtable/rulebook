// What of rules.mjs needs no browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { expectParts, routeChange, zoomOff } from "../rules.mjs";

test("says a viewport stops zoom under twice the size, and only then", () => {
  const off = [
    "user-scalable=no",
    "width=device-width, user-scalable=0",
    "maximum-scale=1.0",
  ];
  const on = [
    "",
    "width=device-width, initial-scale=1",
    "maximum-scale=2",
    "user-scalable=yes",
  ];
  assert.deepEqual(
    off.map(zoomOff),
    off.map(() => true),
  );
  assert.deepEqual(
    on.map(zoomOff),
    on.map(() => false),
  );
});

const page = (failsAt) => {
  let waited = 0;
  return {
    title: async () => "Orders",
    waitForFunction: async () => {
      if (++waited === failsAt) throw new Error("timed out");
    },
  };
};

test("says which half of a route change did not happen", async () => {
  await routeChange(page(0), async () => {});
  await assert.rejects(
    routeChange(page(1), async () => {}),
    /title did not change/,
  );
  await assert.rejects(
    routeChange(page(2), async () => {}),
    /focus is not on/,
  );
});

test("refuses an empty list of parts", async () => {
  await assert.rejects(expectParts({}, []), /parts names nothing/);
});
