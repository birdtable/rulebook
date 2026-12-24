import assert from "node:assert/strict";
import { test } from "node:test";
import { seenDestructive, seenRefusedSubmit } from "../journeys.mjs";
import { held, heldParts, recordText } from "../record.mjs";

const run = {
  commit: "a".repeat(40),
  began: "",
  ended: "",
  passed: true,
  env: {},
};
const part = { item: "design-part", part: "send" };

test("a part may name one side alone, and at least one", () => {
  assert.ok(held({ ...part, height: 44 }));
  assert.ok(held({ ...part, width: 44 }));
  assert.throws(() => held(part), /form's keys/);
});

test("refuses a list no record could hold, naming the part", () => {
  assert.throws(() => heldParts([{ name: "send" }]), /part send names no/);
  assert.throws(
    () => heldParts([{ name: "send", height: 44.5 }]),
    /part send: a size/,
  );
  assert.throws(() => heldParts([{ height: 44 }]), /part number 1 has no name/);
});

test("a bad item takes its own rule's items and no other rule's, and fails the record", () => {
  const lost = [];
  const text = recordText(
    [
      { item: "page-state", page: "a", state: "b" },
      {
        item: "design-list",
        path: "parts.json",
        file: `sha256:${"0".repeat(64)}`,
      },
      { ...part, height: 44.5 },
      { item: "part-look", part: "send", found: 1, width: 44, height: 44 },
    ],
    run,
    (why) => lost.push(why),
  );
  const [first, ...items] = text
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    items.map((one) => one.item),
    ["page-state"],
  );
  assert.equal(first.result, "fail");
  assert.equal(first.items, 1);
  assert.equal(lost.length, 1);
});

test("a state has one control count, the largest", () => {
  const count = { item: "control-count", page: "depot", state: "default" };
  const text = recordText(
    [
      { ...count, controls: 3 },
      { ...count, controls: 5 },
    ],
    run,
  );
  assert.equal(text.match(/control-count/g).length, 1);
  assert.match(text, /"controls":5/);
});

// A page whose evaluate answers in turn; an Error in the list is thrown, as a read is under a new page.
const answering = (...answers) => ({
  waitForLoadState: async () => {},
  viewportSize: () => ({ width: 320, height: 900 }),
  evaluate: async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  },
});
const gone = () => new Error("Execution context was destroyed");
const reported = () => {
  const info = { annotations: [], items: [] };
  info.attach = async (_, { body }) => info.items.push(...JSON.parse(body));
  return info;
};

test("a press that loads another page ends the wait for a question", async () => {
  const info = reported();
  // The walk, the dialogs before, the read under way, and the look for the mark.
  const page = answering(undefined, undefined, gone(), true);
  await seenDestructive(page, info, "delete-shelf", async () => {}, {
    reversible: false,
  });
  assert.equal(info.items[0].asked, false);
  assert.equal(info.annotations.length, 1);
});

test("a press that loads another page ends the wait for a refusal", async () => {
  const info = reported();
  const counted = {
    ...{ fields: 1, unlabelled: 0, wrong_type: 0, unlinked_hint: 0 },
    ...{ invalid: 1, no_message: 0, no_summary: 0 },
  };
  const view = { theme: "light", pointer: "fine" };
  const page = answering(
    ...[undefined, [], gone(), counted, true, undefined, []],
    ...["first-invalid", view],
  );
  await seenRefusedSubmit(
    page,
    info,
    "join",
    { page: "p", state: "s" },
    () => {},
  );
  assert.equal(info.items[0].invalid, 1);
  assert.equal(info.annotations.length, 1);
});

const hosted = {
  GITHUB_ACTIONS: "true",
  GITHUB_WORKFLOW_REF: "o/r/.github/workflows/ci.yml@refs/heads/main",
  GITHUB_RUN_ID: "7",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_JOB: "browser",
};
const seen = [{ item: "page-state", page: "a", state: "b" }];
const head = (env, lost) =>
  JSON.parse(
    recordText(seen, { ...run, env }, (why) => lost.push(why)).split("\n")[0],
  );

test("a hosted record's job is the check run's number, never the job's name", () => {
  const lost = [];
  const first = head({ ...hosted, GRAGAS_CHECK_RUN: "4242" }, lost);
  assert.equal(first.where.job, "4242");
  assert.equal(first.result, "pass");
  assert.deepEqual(lost, []);
});

test("a hosted run without the check run's number fails and says what to pass", () => {
  for (const given of [undefined, "", "browser"]) {
    const lost = [];
    const first = head({ ...hosted, GRAGAS_CHECK_RUN: given }, lost);
    assert.equal(first.result, "fail");
    assert.equal("job" in first.where, false);
    assert.match(lost.join(), /GRAGAS_CHECK_RUN.*job\.check_run_id/);
  }
});
