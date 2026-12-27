import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { holdPair } from "../pair.mjs";

const folder = (files) => {
  const at = mkdtempSync(join(tmpdir(), "pair-"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(at, name), JSON.stringify(content));
  }
  return at;
};

// A page that answers as told: what was pressed is kept, and `wrong` is what the parts look finds.
const fake = ({ wrong = [], moves = true } = {}) => {
  const pressed = [];
  return {
    pressed,
    goto: async () => {},
    title: async () => "Orders",
    click: async (selector) => pressed.push(selector),
    waitForFunction: async () => {
      if (!moves) throw new Error("timeout");
    },
    evaluate: async () => wrong,
  };
};

test("a journey presses what the pair names and holds the route change", async () => {
  const at = folder({ "journey.json": { click: "nav a" } });
  const page = fake();
  await holdPair(page, at);
  assert.deepEqual(page.pressed, ["nav a"]);
  await assert.rejects(
    holdPair(fake({ moves: false }), at),
    /after the route change/,
  );
});

test("a parts list that finds something wrong fails the side", async () => {
  const at = folder({ "parts.json": [{ name: "topbar", height: 48 }] });
  await holdPair(fake(), at);
  await assert.rejects(
    holdPair(fake({ wrong: ["topbar: not on the page"] }), at),
    /not on the page/,
  );
});

test("a pair that names nothing is refused", async () => {
  await assert.rejects(holdPair(fake(), folder({})), /names no journey/);
});
