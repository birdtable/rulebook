// The recorded run a later check judges: record.jsonl, one line about the run and then one line an
// item. An item is what was seen, never a verdict. Every item's form is in the one table here, and
// nothing is written that the table doesn't hold. Pure but for the two attaching helpers.
import { createHash } from "node:crypto";

export const itemsAttachment = "browser-kit-items";

const label = "label";
const count = "count";
const flag = "yes/no";
const view = {
  page: label,
  state: label,
  width: count,
  theme: ["light", "dark"],
  pointer: ["fine", "coarse"],
};

/** Each item's keys and the kind of each: label, count, yes/no, path, digest, list, or a closed list of words. */
export const forms = Object.freeze({
  "page-state": { page: label, state: label },
  "route-change": {
    journey: label,
    title_changed: flag,
    focus: ["heading", "main", "other"],
  },
  "spacing-look": { ...view, boxes: count, cut: count },
  "viewport-meta": { page: label, scalable: flag, max_scale_percent: count },
  "target-look": { ...view, targets: count, under_24: count, under_44: count },
  "design-list": { path: "path", file: "digest" },
  // A part may name one side alone: see `either`.
  "design-part": { part: label, width: count, height: count },
  "part-look": { part: label, found: count, width: count, height: count },
  "outline-look": { ...view, headings: count, skipped: count },
  "status-look": { ...view, statuses: count, wordless: count },
  "link-look": { ...view, links: count, unsaid_elsewhere: count, here: count },
  "scroll-look": {
    ...view,
    over_px: count,
    past_box: count,
    bare_scroller: count,
    uncounted_table: count,
  },
  "shift-look": { ...view, moved_px: count, score_thousandths: count },
  "contrast-look": { ...view, passed: count, failed: count, unsure: count },
  "notice-seen": {
    case: label,
    moved_focus: flag,
    announced: flag,
    left_by_itself: flag,
    kind: ["status", "error", "action"],
    advanced_millis: count,
  },
  "field-look": {
    ...view,
    fields: count,
    unlabelled: count,
    wrong_type: count,
    unlinked_hint: count,
    invalid: count,
    no_message: count,
    no_summary: count,
    value_lost: count,
  },
  "control-count": { page: label, state: label, controls: count },
  "press-look": { ...view, control: label, moved_px: count, resized_px: count },
  "long-text-look": { ...view, slots: count, lengthened: count },
  "handler-look": {
    ...view,
    handlers: count,
    unfocusable: count,
    keyless: count,
  },
  "copy-press": {
    control: label,
    clipboard: ["works", "refused"],
    said: ["copied", "failed", "nothing"],
  },
  "form-list": { forms: "list" },
  "refused-submit": {
    form: label,
    invalid: count,
    focus: ["first-invalid", "summary", "other"],
  },
  "action-list": { actions: "list" },
  "destructive-action": {
    action: label,
    reversible: flag,
    asked: flag,
    undo: flag,
    focus: ["safe", "other"],
  },
  "plant-corpus": { path: "path", file: "digest", plants: count },
  "corpus-plant": {
    plant: label,
    rule: label,
    caught: flag,
    instruction: flag,
  },
  "overlay-list": { overlays: "list" },
  "overlay-probe": {
    overlay: label,
    modal: flag,
    focus_in: flag,
    tab_stayed: flag,
    escape_closed: flag,
    focus_back: flag,
  },
});

const kinds = {
  label: (v) =>
    typeof v === "string" &&
    v !== "" &&
    v.length <= 200 &&
    !/[\u0000-\u001f\u007f]/.test(v),
  count: (v) => Number.isSafeInteger(v) && v >= 0,
  "yes/no": (v) => typeof v === "boolean",
  list: (v) => Array.isArray(v) && v.every((one) => kinds.label(one)),
  digest: (v) => /^sha256:[0-9a-f]{64}$/.test(v),
  path: (v) =>
    kinds.label(v) && !v.startsWith("/") && !v.split("/").includes(".."),
};

// Keys of which an item may lack some, though never all.
const either = { "design-part": ["width", "height"] };

/**
 * Refuses a design's list that no record could hold, naming the part: each has a name and a width, a
 * height or both, in whole CSS px.
 */
export function heldParts(list) {
  if (!Array.isArray(list)) throw new Error("browser-kit: parts is no list");
  for (const [at, part] of list.entries()) {
    const called = kinds.label(part?.name) ? part.name : `number ${at + 1}`;
    if (called !== part.name) {
      throw new Error(`browser-kit: part ${called} has no name`);
    }
    const sides = ["width", "height"].filter(
      (side) => part[side] !== undefined,
    );
    if (sides.length === 0) {
      throw new Error(`browser-kit: part ${called} names no width or height`);
    }
    if (!sides.every((side) => kinds.count(part[side]))) {
      throw new Error(`browser-kit: part ${called}: a size is no whole number`);
    }
  }
  return list;
}

/** Throws unless the item has exactly its form's keys, each of its kind. It quotes no value. */
export function held(item) {
  const form = Object.hasOwn(forms, item.item) ? forms[item.item] : undefined;
  if (form === undefined)
    throw new Error("browser-kit: an item of no known form");
  const keys = Object.keys(item).filter((key) => key !== "item");
  const may = either[item.item] ?? [];
  if (
    keys.some((key) => !Object.hasOwn(form, key)) ||
    Object.keys(form).some(
      (key) => !keys.includes(key) && !may.includes(key),
    ) ||
    (may.length > 0 && !may.some((key) => keys.includes(key)))
  ) {
    throw new Error(`browser-kit: ${item.item} does not have its form's keys`);
  }
  for (const [key, kind] of Object.entries(form)) {
    if (!keys.includes(key)) continue;
    const good = Array.isArray(kind)
      ? kind.includes(item[key])
      : kinds[kind](item[key]);
    if (!good)
      throw new Error(`browser-kit: ${item.item}: ${key} is not of its kind`);
  }
  return item;
}

/**
 * The host's line: a hosted job says where it ran, any other machine only that it is local. The job
 * is the check run's number, which the CI step passes in GRAGAS_CHECK_RUN: no default variable holds
 * it, and a job's name may hold a private word. Without it the line has no job.
 */
export function where(env) {
  if (env.GITHUB_ACTIONS !== "true") return { host: "local" };
  const file = (env.GITHUB_WORKFLOW_REF ?? "").split("@")[0].split("/").pop();
  return {
    host: "hosted",
    workflow: file,
    run: Number(env.GITHUB_RUN_ID),
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
    ...(/^[0-9]+$/.test(env.GRAGAS_CHECK_RUN ?? "") && {
      job: env.GRAGAS_CHECK_RUN,
    }),
  };
}

/**
 * The parts' items: the design's list as the project tracks it, and for each part what was seen.
 * Of several pages the look furthest from the design is kept, so that none hides another.
 */
export function partItems(path, bytes, looks) {
  const list = JSON.parse(bytes.toString("utf8"));
  const items = [
    {
      item: "design-list",
      path,
      file: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    },
  ];
  for (const part of list) {
    const seen = looks.flatMap((look) =>
      look.filter((one) => one.part === part.name),
    );
    if (seen.length === 0) continue;
    const named = ["width", "height"].filter(
      (side) => part[side] !== undefined,
    );
    const off = (one) =>
      named.reduce((sum, side) => sum + Math.abs(one[side] - part[side]), 0);
    const drawn = seen
      .filter((one) => one.found > 0)
      .sort((a, b) => off(b) - off(a));
    items.push(
      {
        item: "design-part",
        part: part.name,
        ...Object.fromEntries(named.map((side) => [side, part[side]])),
      },
      drawn[0] === undefined
        ? { item: "part-look", part: part.name, found: 0, width: 0, height: 0 }
        : { item: "part-look", ...drawn[0] },
    );
  }
  return items;
}

/** One viewport-meta a page: of states that differ, the one that stops zoom most. */
function onePerPage(items) {
  const worst = (item) =>
    (item.scalable ? 0 : 1000) +
    (item.max_scale_percent > 0 ? 500 - item.max_scale_percent : 0);
  const kept = new Map();
  for (const item of items) {
    // And one control count a state: of widths that show different counts, the largest.
    const count = item.item === "control-count";
    const at =
      item.item === "viewport-meta"
        ? item.page
        : JSON.stringify(count ? [item.item, item.page, item.state] : item);
    const had = kept.get(at);
    const more = count
      ? item.controls > had?.controls
      : had !== undefined && worst(item) > worst(had);
    if (had === undefined || more) kept.set(at, item);
  }
  return [...kept.values()];
}

// The items that are read together: one that is not of its form takes its group with it, so that
// no rule is judged on a part of what it needs.
const groups = [
  ["design-list", "design-part", "part-look"],
  ["overlay-list", "overlay-probe"],
  ["control-count", "press-look"],
  ["form-list", "refused-submit"],
  ["action-list", "destructive-action"],
  ["plant-corpus", "corpus-plant"],
];
const groupOf = (name) =>
  groups.find((group) => group.includes(name))?.[0] ?? name;

/**
 * The record's text. `run` is { commit, began, ended, passed, env }. An item that can't be written
 * fails the record's result, and `lost` is told why.
 */
export function recordText(items, run, lost = () => {}) {
  const dropped = new Set();
  const good = [];
  for (const item of onePerPage(items)) {
    try {
      good.push(held(item));
    } catch (error) {
      dropped.add(groupOf(item.item));
      lost(error.message);
    }
  }
  const lines = good.filter((item) => !dropped.has(groupOf(item.item)));
  const host = where(run.env);
  const unnumbered = host.host === "hosted" && host.job === undefined;
  if (unnumbered) {
    lost(
      "browser-kit: the recording step needs GRAGAS_CHECK_RUN: ${{ job.check_run_id }} in its env",
    );
  }
  const first = {
    form: 1,
    kind: "test",
    id: run.env.GITHUB_RUN_ID ?? "local",
    items: lines.length,
    commit: run.commit,
    began: run.began,
    ended: run.ended,
    result: run.passed && dropped.size === 0 && !unnumbered ? "pass" : "fail",
    where: host,
  };
  return (
    [first, ...lines].map((line) => JSON.stringify(line)).join("\n") + "\n"
  );
}

export const attach = (info, items) =>
  info.attach(itemsAttachment, {
    body: JSON.stringify(items.map(held)),
    contentType: "application/json",
  });

/**
 * A journey's word on a route change: it acts, waits for the title to change and for focus to be on
 * the heading or the main landmark, and records what it saw either way. `name` is the journey's label.
 */
export async function seenRouteChange(
  page,
  info,
  name,
  act,
  { timeout = 2000 } = {},
) {
  const before = await page.title();
  await act();
  const soon = async (check, given) => {
    try {
      await page.waitForFunction(check, given, { timeout });
      return true;
    } catch {
      return false;
    }
  };
  const changed = await soon((title) => document.title !== title, before);
  await soon(() => document.activeElement?.matches("h1, main, [role=main]"));
  const focus = await page.evaluate(() => {
    const at = document.activeElement;
    if (at?.matches("h1")) return "heading";
    return at?.matches("main, [role=main]") ? "main" : "other";
  });
  await attach(info, [
    { item: "route-change", journey: name, title_changed: changed, focus },
  ]);
}

const live =
  "[role=status], [role=alert], [role=log], [aria-live=polite], [aria-live=assertive]";
const words = (page) =>
  page.evaluate(
    (live) =>
      [...document.querySelectorAll(live)]
        .filter((node) => node.checkVisibility({ visibilityProperty: true }))
        .map((node) => node.textContent.trim())
        .filter((text) => text !== ""),
    live,
  );

/**
 * A journey's word on a notice. `kind` is the journey's: status, error or action. With `advance`
 * the test's clock goes on that far afterwards (page.clock.install before the page is opened), and
 * the record says whether the words were gone by then. An error or an action needs it.
 */
export async function seenNotice(
  page,
  info,
  name,
  act,
  { kind, advance = 0, timeout = 2000 },
) {
  if (kind !== "status" && !(advance > 0)) {
    throw new Error(
      "browser-kit: an error or an action notice needs the clock to go on",
    );
  }
  const before = await words(page);
  // What the reader presses takes the focus by the press: that is no move by the change.
  const focused = await page.evaluateHandle(() => {
    const was = { at: document.activeElement, pressed: null };
    const press = (event) =>
      (was.pressed = event.target.closest(
        "button, a, input, select, [tabindex]",
      ));
    document.addEventListener("click", press, { capture: true, once: true });
    return was;
  });
  await act();
  let now = [];
  const until = Date.now() + timeout;
  do {
    now = (await words(page)).filter((text) => !before.includes(text));
  } while (now.length === 0 && Date.now() < until);
  const moved = await focused.evaluate(
    ({ at, pressed }) =>
      ![at, pressed, document.body].includes(document.activeElement),
  );
  if (advance > 0) await page.clock.runFor(advance);
  const after = advance > 0 ? await words(page) : [];
  await attach(info, [
    {
      item: "notice-seen",
      case: name,
      moved_focus: moved,
      announced: now.length > 0,
      left_by_itself: advance > 0 && now.some((text) => !after.includes(text)),
      kind,
      advanced_millis: advance,
    },
  ]);
}

/**
 * A journey's word on an overlay: opened from the keyboard, tabbed through, closed with Escape.
 * `name` is the label the project's list of overlays has, `opener` a locator.
 */
export async function seenOverlay(page, info, name, opener) {
  const overlay = "dialog[open], [role=dialog], [role=alertdialog]";
  // On the body under a modal the browser holds, the focus is in the browser's own bar.
  const inside = (overlay) =>
    (document.activeElement === document.body &&
      document.querySelector(overlay)?.matches(":modal") === true) ||
    document.activeElement?.closest(overlay) != null;
  await opener.focus();
  await opener.press("Enter");
  await page.waitForSelector(overlay);
  const modal = await page.evaluate(
    (overlay) =>
      document.querySelector(overlay).matches(":modal, [aria-modal=true]"),
    overlay,
  );
  const focusIn = await page.evaluate(
    (overlay) => document.activeElement?.closest(overlay) != null,
    overlay,
  );
  let stayed = focusIn;
  // More presses than a small dialog has controls, so a way out is met.
  for (let press = 0; stayed && press < 20; press += 1) {
    await page.keyboard.press("Tab");
    stayed = await page.evaluate(inside, overlay);
  }
  await page.keyboard.press("Escape");
  const closed = await page.evaluate(
    (overlay) =>
      ![...document.querySelectorAll(overlay)].some((node) =>
        node.checkVisibility(),
      ),
    overlay,
  );
  const back = await opener.evaluate((node) => node === document.activeElement);
  await attach(info, [
    {
      item: "overlay-probe",
      overlay: name,
      modal,
      focus_in: focusIn,
      tab_stayed: stayed,
      escape_closed: closed,
      focus_back: back,
    },
  ]);
}
