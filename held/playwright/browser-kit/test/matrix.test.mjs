import assert from "node:assert/strict";
import { test } from "node:test";
import { cases, entries } from "../matrix.mjs";

const pages = [{ name: "orders", path: "/orders", ready: "main" }];

test("opens each page at the book's widths, both themes, and by touch", () => {
  const names = cases({ pages }).map((run) => run.name);
  assert.deepEqual(names, [
    "orders default 320 light",
    "orders default 320 dark",
    "orders default 390 light",
    "orders default 390 dark",
    "orders default 1440 light",
    "orders default 1440 dark",
    "orders default 390 touch light",
    "orders default 390 touch dark",
  ]);
});

test("runs axe at 390 and 1440, and only the targets and errors by touch", () => {
  const all = cases({ pages });
  const axe = all.filter((run) =>
    run.looks.includes("web-accessibility-1-axe"),
  );
  assert.deepEqual([...new Set(axe.map((run) => run.width))], [390, 1440]);
  assert.ok(axe.every((run) => !run.touch));
  assert.deepEqual(all.find((run) => run.touch).looks, [
    "web-testing-10-console",
    "web-layout-6-press",
    "web-layout-5-small-target",
  ]);
});

test("gives each state its steps", () => {
  const after = () => {};
  const got = cases({
    pages: [
      { name: "a", path: "/", ready: "main", states: { open: { after } } },
    ],
    widths: [390],
    themes: ["light"],
  });
  // One by pointer and one by touch.
  assert.equal(got.length, 2);
  assert.equal(got[0].after, after);
  assert.equal(got[0].before, undefined);
});

test("looks only for the entries that are on", () => {
  const got = cases({ pages, entries: ["web-testing-10-console"] });
  assert.ok(got.every((run) => run.looks.join() === "web-testing-10-console"));
  assert.equal(Object.keys(entries).length, 16);
});

for (const [name, config, said] of [
  ["no pages", {}, /pages names nothing/],
  ["no page in the list", { pages: [] }, /pages names nothing/],
  ["no width", { pages, widths: [] }, /widths names nothing/],
  ["no theme", { pages, themes: [] }, /themes names nothing/],
  ["no entry", { pages, entries: [] }, /entries names nothing/],
  ["an unknown entry", { pages, entries: ["x"] }, /no entry is called x/],
  ["a page named twice", { pages: [...pages, ...pages] }, /named twice/],
  ["a mark in a name", { pages: [{ name: "a|b" }] }, /without/],
  ["no state", { pages: [{ name: "a", states: {} }] }, /names no state/],
]) {
  test(`refuses ${name}`, () => {
    assert.throws(() => cases(config), said);
  });
}

test("needs a ready selector for each state, its own or its page's", () => {
  const page = { name: "a", path: "/" };
  assert.throws(() => cases({ pages: [page] }), /names no ready selector/);
  const states = { open: { ready: "dialog" }, closed: null };
  assert.throws(() => cases({ pages: [{ ...page, states }] }), /ready/);
  const got = cases({ pages: [{ ...page, ready: "main", states }] });
  assert.deepEqual(
    [...new Set(got.map((run) => run.ready))],
    ["dialog", "main"],
  );
});

test("refuses a list that leaves its entry never looked at", () => {
  assert.throws(() => cases({ pages, axeWidths: [] }), /axeWidths/);
  assert.throws(() => cases({ pages, widths: [320] }), /axeWidths/);
  assert.throws(() => cases({ pages, touchWidths: [] }), /touchWidths/);
  const only = ["web-testing-10-console"];
  assert.ok(
    cases({ pages, axeWidths: [], touchWidths: [], entries: only }).length > 0,
  );
});
