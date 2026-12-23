// What is measured in the open page. No finding quotes a text of the page or of
// an error: either can hold a secret.

import {
  fieldFindings,
  fields,
  handlers,
  lengthen,
  presses,
  stopMotion,
} from "./looks.mjs";
import { marked, shiftFindings, spaced, zoomSaid } from "./rules.mjs";

/** A script's place: its path without query or fragment, and line:column. */
export function place(url, line, column) {
  let path = "no script";
  try {
    const parsed = new URL(url);
    // A data: or blob: address is content, not a place.
    if (["http:", "https:", "file:"].includes(parsed.protocol)) {
      path = parsed.pathname;
    }
  } catch {
    // An address that is none stays "no script".
  }
  return line === undefined
    ? { where: path }
    : { where: path, at: `${line}:${column}` };
}

// Only stack frames are read: the lines before them are the message.
const frame =
  /^(?:\s+at\s|[^\s@]*@)[^\n]*?((?:https?|file):[^\s()]+):(\d+):(\d+)\)?$/m;

/** Where an error was thrown, from its stack's first frame. */
export function thrownAt(stack) {
  const found = frame.exec(stack ?? "");
  return found === null ? place("") : place(found[1], found[2], found[3]);
}

/** Listens from now on; call it before the page is opened. */
export function listen(page) {
  const findings = [];
  const add = (what, at) =>
    findings.push({ entry: "web-testing-10-console", what, ...at });
  // An unhandled rejection arrives here as a thrown error does.
  page.on("pageerror", (error) => add("a thrown error", thrownAt(error.stack)));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const { url, lineNumber, columnNumber } = message.location();
    add("a console error", place(url, lineNumber, columnNumber));
  });
  return findings;
}

/** Runs inside the page, so it names nothing outside itself. */
function inPage({ minimum }) {
  const counted = { targets: 0, under_24: 0, under_44: 0 };
  const layout = {
    over_px: 0,
    past_box: 0,
    bare_scroller: 0,
    uncounted_table: 0,
  };
  const found = [];
  const add = (entry, element, what) =>
    found.push({
      entry,
      where: element === null ? "document" : describe(element),
      what,
    });

  const deep = (root) =>
    [...root.querySelectorAll("*")].flatMap((e) =>
      e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
    );

  // What an element stands in as drawn: its slot's place, or its root's host.
  function up(element) {
    let at =
      element.assignedSlot ??
      element.parentElement ??
      element.getRootNode().host ??
      null;
    while (at?.localName === "slot") at = up(at);
    return at;
  }
  const byId = (element, id) => element.getRootNode().getElementById(id);

  // A short path by tag and place, from the nearest id that was written by hand.
  function describe(element) {
    const parts = [];
    for (
      let at = element;
      at !== null && at !== document.body;
      at = at.parentElement ?? at.getRootNode().host ?? null
    ) {
      const tag = at.localName;
      if (at.id !== "" && !/^[:«]|\d{3}/.test(at.id)) {
        parts.unshift(`${tag}#${at.id}`);
        break;
      }
      const same = [...(at.parentNode?.children ?? [])].filter(
        (c) => c.localName === tag,
      );
      parts.unshift(
        same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(at) + 1})` : tag,
      );
      if (parts.length === 4) break;
    }
    return parts.join(">") || element.localName;
  }

  const shown = (element) =>
    element.checkVisibility({
      visibilityProperty: true,
      opacityProperty: true,
    });

  const root = document.scrollingElement;
  if (root.scrollWidth > root.clientWidth + 1) {
    layout.over_px = root.scrollWidth - root.clientWidth;
    add("web-layout-1-sideways-scroll", null, "wider than the window");
  }

  const past = [];
  for (const element of deep(document.body)) {
    if (!shown(element)) continue;
    const style = getComputedStyle(element);

    const scrolls = style.overflowX === "auto" || style.overflowX === "scroll";
    if (scrolls && element.scrollWidth > element.clientWidth + 1) {
      if (element.tabIndex < 0) {
        add("web-layout-1-scroll-box", element, "scrolls and takes no focus");
      }
      const named = ["aria-label", "aria-labelledby", "title"].some(
        (name) => (element.getAttribute(name) ?? "").trim() !== "",
      );
      if (!named)
        add("web-layout-1-scroll-box", element, "scrolls and has no name");
      if (element.tabIndex < 0 || !named) layout.bare_scroller += 1;
      // A wide table's box says how many rows it holds: a number in its name or caption.
      const table = element.querySelector("table");
      if (table !== null) {
        const labels = (element.getAttribute("aria-labelledby") ?? "")
          .split(/\s+/)
          .map((id) => byId(element, id)?.textContent ?? "");
        const says = [
          element.getAttribute("aria-label"),
          table.caption?.textContent,
          ...labels,
        ];
        if (!says.some((text) => /\d/.test(text ?? "")))
          layout.uncounted_table += 1;
      }
    }

    // In the flow only: what is placed by hand leaves its box on purpose.
    if (style.position === "absolute" || style.position === "fixed") continue;
    const parent = up(element);
    let inside = false;
    for (let at = parent; at !== null; at = up(at)) {
      if (past.includes(at)) inside = true;
    }
    if (parent === null || parent === document.body || inside) continue;
    // Inside a box that scrolls or clips, the box is what is measured.
    let held = false;
    for (let at = parent; at !== null && at !== document.body; at = up(at)) {
      if (getComputedStyle(at).overflowX !== "visible") held = true;
    }
    if (held || getComputedStyle(parent).display === "contents") continue;
    const box = element.getBoundingClientRect();
    const around = parent.getBoundingClientRect();
    if (
      box.width > 0 &&
      (box.right > around.right + 1 || box.left < around.left - 1)
    ) {
      past.push(element);
      layout.past_box += 1;
      add("web-layout-1-past-its-box", element, "passes its box");
    }
  }

  const controls =
    "a[href], button, input:not([type=hidden]), select, textarea, summary, " +
    "[role=button], [role=link], [role=checkbox], [role=radio], [role=switch], " +
    "[role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], " +
    "[role=option], [role=combobox], [role=slider], [role=spinbutton]";
  const big = (box, least) =>
    box.width >= least - 0.5 && box.height >= least - 0.5;
  for (const element of deep(document).filter((e) => e.matches(controls))) {
    // A control drawn by its label alone is pressed there.
    const drawn = [...(element.labels ?? [])].filter(shown);
    if (element.matches(":disabled") || (!shown(element) && drawn.length === 0))
      continue;
    const box = element.getBoundingClientRect();
    const labels = drawn.map((label) => label.getBoundingClientRect());
    // Hidden from sight but kept for a reader, with no label to press.
    if (labels.length === 0 && box.width <= 1 && box.height <= 1) continue;
    // WCAG 2.5.8's exception: a link in a sentence.
    const inSentence =
      element.localName === "a" &&
      getComputedStyle(element).display === "inline" &&
      [...element.parentNode.childNodes].some(
        (node) =>
          node.nodeType === Node.TEXT_NODE && /\p{L}/u.test(node.textContent),
      );
    if (inSentence) continue;
    const under = (least) => ![box, ...labels].some((one) => big(one, least));
    counted.targets += 1;
    counted.under_24 += under(24) ? 1 : 0;
    counted.under_44 += under(44) ? 1 : 0;
    if (!under(minimum)) continue;
    add("web-layout-5-small-target", element, `smaller than ${minimum} px`);
  }
  return { found, counted, layout };
}

// axe's selectors can quote an attribute's value: a link's address among them.
export const bare = (selector) =>
  selector.replace(/\[([\w:-]+)[~|^$*]?="(?:[^"\\]|\\.)*"\]/g, "[$1]");

/** What axe found. An incomplete check is a finding; no axe is not a pass. */
async function axe(page, Builder) {
  const entry = "web-accessibility-1-axe";
  if (Builder === undefined) {
    return {
      findings: [],
      notJudged: [{ entry, why: "no axe was handed in" }],
    };
  }
  try {
    const result = await new Builder({ page }).analyze();
    const read = (rules, kind) =>
      rules.flatMap((rule) =>
        rule.nodes.map((node) => ({
          entry,
          where: bare(node.target.flat().join(" ")),
          what: `${kind}: ${rule.id}`,
        })),
      );
    const findings = [
      ...read(result.violations, "violation"),
      ...read(result.incomplete, "incomplete"),
    ];
    // The elements axe held to contrast, for the record.
    const nodes = (rules = []) =>
      rules
        .filter((rule) => rule.id === "color-contrast")
        .flatMap((rule) => rule.nodes).length;
    const contrast = {
      passed: nodes(result.passes),
      failed: nodes(result.violations),
      unsure: nodes(result.incomplete),
    };
    return { findings, notJudged: [], contrast };
  } catch {
    return { findings: [], notJudged: [{ entry, why: "axe did not finish" }] };
  }
}

/**
 * Looks at the open page, at the entries this case names. The kit imports no package: Builder is the
 * project's AxeBuilder, handed in by its spec.
 */
export async function measure(page, run, Builder) {
  await page.evaluate(stopMotion);
  const { found, counted, layout } = await page.evaluate(inPage, {
    minimum: run.touch ? 44 : 24,
  });
  const findings = found.filter((finding) => run.looks.includes(finding.entry));
  const at = {
    page: run.page,
    state: run.state,
    width: run.width,
    theme: run.theme,
    pointer: run.touch ? "coarse" : "fine",
  };
  const items = [];
  if (run.looks.includes("web-layout-5-small-target")) {
    items.push({ item: "target-look", ...at, ...counted });
  }
  const counts = {};
  const said = (await marked(page, counts)) ?? [];
  const moved = run.looks.includes("web-layout-3-shift")
    ? await page.evaluate(() => window.__shifts)
    : undefined;
  const shifts = run.looks.includes("web-layout-3-shift")
    ? shiftFindings(moved)
    : { findings: [], notJudged: [] };
  if (run.looks.includes("web-layout-1-sideways-scroll")) {
    items.push({ item: "scroll-look", ...at, ...layout });
  }
  for (const [entry, item, keys] of [
    [
      "web-accessibility-3-heading-order",
      "outline-look",
      ["headings", "skipped"],
    ],
    [
      "web-accessibility-4-status-words",
      "status-look",
      ["statuses", "wordless"],
    ],
    [
      "web-forms-7-link-words",
      "link-look",
      ["links", "unsaid_elsewhere", "here"],
    ],
  ]) {
    if (run.looks.includes(entry) && counts[keys[0]] !== undefined) {
      items.push({
        item,
        ...at,
        ...Object.fromEntries(keys.map((key) => [key, counts[key]])),
      });
    }
  }
  // A browser that reports no shift writes no look: not checked.
  if (moved) {
    items.push({
      item: "shift-look",
      ...at,
      moved_px: Math.round(moved.moved),
      score_thousandths: Math.round(moved.score * 1000),
    });
  }
  findings.push(
    ...said.filter((f) => run.looks.includes(f.entry)),
    ...shifts.findings,
  );
  const checked = run.looks.includes("web-accessibility-1-axe")
    ? await axe(page, Builder)
    : { findings: [], notJudged: [] };
  if (checked.contrast !== undefined)
    items.push({ item: "contrast-look", ...at, ...checked.contrast });
  if (run.looks.includes("web-forms-1-field-markup")) {
    const counted = await fields(page);
    // Where a field is invalid something was typed, and only the journey saw what: it writes that look.
    if (counted?.fields !== undefined && counted.invalid === 0) {
      items.push({ item: "field-look", ...at, ...counted, value_lost: 0 });
      findings.push(...fieldFindings(counted));
    }
  }
  if (run.looks.includes("web-accessibility-12-handlers")) {
    const heard = await handlers(page);
    if (heard?.counted !== undefined) {
      items.push({ item: "handler-look", ...at, ...heard.counted });
      findings.push(...heard.findings);
    }
  }
  // The two that write to the page: the spacing style and the long text.
  const seen = {};
  const raised = run.looks.some((entry) =>
    entry.startsWith("web-accessibility-6-"),
  )
    ? (await spaced(page, seen)).filter((finding) =>
        run.looks.includes(finding.entry),
      )
    : [];
  if (seen.boxes !== undefined) {
    items.push(
      { item: "spacing-look", ...at, boxes: seen.boxes, cut: seen.cut },
      { item: "viewport-meta", page: run.page, ...zoomSaid(seen.viewport) },
    );
  }
  if (run.looks.includes("web-layout-2-long-text")) {
    const filled = await lengthen(page);
    if (filled?.slots !== undefined) {
      items.push({
        item: "long-text-look",
        ...at,
        slots: filled.slots,
        lengthened: filled.lengthened,
      });
      if (filled.over || filled.lengthened < filled.slots) {
        findings.push({
          entry: "web-layout-2-long-text",
          where: "document",
          what: "does not hold long text",
        });
      }
    }
  }
  // Last of all: a press runs the page's own handlers, which can show something else.
  if (run.looks.includes("web-layout-6-press") && page.locator !== undefined) {
    const pressed = await presses(page);
    items.push({
      item: "control-count",
      page: run.page,
      state: run.state,
      controls: pressed.length,
    });
    for (const one of pressed) {
      items.push({ item: "press-look", ...at, ...one });
      if (one.moved_px > 0 || one.resized_px > 0) {
        findings.push({
          entry: "web-layout-6-press",
          where: one.control,
          what: "moves or scales when pressed",
        });
      }
    }
  }
  return {
    items,
    findings: [...findings, ...checked.findings, ...raised],
    notJudged: [...shifts.notJudged, ...checked.notJudged],
  };
}
