// The looks of C34 that are not part of the sweep of measure(): the sweep calls spaced() and a
// project's journey calls routeChange() and expectParts(). No dependency of its own.
import { stopMotion } from "./looks.mjs";

/** Whether a viewport meta's content stops a reader from zooming to twice the size. */
export function zoomOff(content) {
  const said = new Map(
    content
      .toLowerCase()
      .split(/[,;]/)
      .map((part) => part.split("=").map((word) => word.trim()))
      .filter((pair) => pair.length === 2),
  );
  const scalable = said.get("user-scalable");
  if (scalable === "no" || scalable === "0") return true;
  const most = Number.parseFloat(said.get("maximum-scale") ?? "");
  return Number.isFinite(most) && most < 2;
}

// WCAG 1.4.12's spacing, which a reader may set on any page.
const spacing = `
* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p { margin-block-end: 2em !important; }`;

/** What the viewport's content says of zoom, as a record holds it. */
export function zoomSaid(content) {
  const said = new Map(
    content
      .toLowerCase()
      .split(/[,;]/)
      .map((part) => part.split("=").map((word) => word.trim()))
      .filter((pair) => pair.length === 2),
  );
  const most = Number.parseFloat(said.get("maximum-scale") ?? "");
  return {
    scalable: !["no", "0"].includes(said.get("user-scalable")),
    max_scale_percent:
      Number.isFinite(most) && most > 0 ? Math.round(most * 100) : 0,
  };
}

/** The boxes that cut their text off once the spacing is raised, and a viewport that stops zoom. */
export async function spaced(page, seen = {}) {
  // Every viewport meta is read: the one that stops zoom is the one that is kept.
  const said = [].concat(
    await page.evaluate(() =>
      [...document.querySelectorAll("meta[name=viewport]")].map(
        (meta) => meta.getAttribute("content") ?? "",
      ),
    ),
  );
  const viewport = said.find(zoomOff) ?? said.at(-1) ?? "";
  seen.viewport = viewport;
  const findings = zoomOff(viewport)
    ? [
        {
          entry: "web-accessibility-6-zoom-off",
          where: "document",
          what: "zoom is disabled",
        },
      ]
    : [];
  const style = await page.addStyleTag({ content: spacing });
  const clipped = await page.evaluate((spacing) => {
    const found = [];
    let boxes = 0;
    const deep = (root) =>
      [...root.querySelectorAll("*")].flatMap((e) =>
        e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
      );
    // The spacing goes into each open shadow root: the page's style stops at them.
    const added = deep(document)
      .filter((element) => element.shadowRoot)
      .map((host) => {
        const style = document.createElement("style");
        style.textContent = spacing;
        host.shadowRoot.append(style);
        return style;
      });
    // What an element draws as text: what is in its shadow root or its slots too.
    const text = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (node.localName === "style" || node.localName === "script") return "";
      const assigned = node.localName === "slot" ? node.assignedNodes() : [];
      const under =
        assigned.length > 0
          ? assigned
          : [...(node.shadowRoot ?? node).childNodes];
      return under.map(text).join("");
    };
    const place = (element) => {
      const parts = [];
      for (
        let at = element;
        at !== null && at !== document.body;
        at = at.parentElement ?? at.getRootNode().host ?? null
      ) {
        if (at.id !== "") {
          parts.unshift(`${at.localName}#${at.id}`);
          break;
        }
        const same = [...at.parentNode.children].filter(
          (c) => c.localName === at.localName,
        );
        parts.unshift(
          same.length > 1
            ? `${at.localName}:nth-of-type(${same.indexOf(at) + 1})`
            : at.localName,
        );
      }
      return parts.join(">");
    };
    const cuts = (value) => value === "hidden" || value === "clip";
    for (const element of deep(document.body)) {
      // What is hidden from sight and kept for a reader is a box of one pixel.
      if (element.clientWidth <= 1 || element.clientHeight <= 1) continue;
      if (text(element).trim() === "" || !element.checkVisibility()) continue;
      boxes += 1;
      const style = getComputedStyle(element);
      const wide =
        cuts(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
      const tall =
        cuts(style.overflowY) &&
        element.scrollHeight > element.clientHeight + 1;
      if (wide || tall) found.push(place(element));
    }
    for (const style of added) style.remove();
    return { found, boxes };
  }, spacing);
  await style.evaluate((node) => node.remove());
  return [
    ...findings,
    ...(Object.assign(seen, {
      boxes: clipped.boxes,
      cut: clipped.found.length,
    }),
    clipped.found).map((where) => ({
      entry: "web-accessibility-6-clipped-text",
      where,
      what: "cuts its text off with raised spacing",
    })),
  ];
}

/**
 * Acts, then holds a route change to web.routing: the title changes and focus is on the page's
 * heading or its main landmark. Both are waited for on the page, never on a clock.
 */
export async function routeChange(page, act) {
  const before = await page.title();
  await act();
  const held = async (what, check, given) => {
    try {
      await page.waitForFunction(check, given);
    } catch {
      throw new Error(`browser-kit: after the route change, ${what}`);
    }
  };
  await held(
    "the document title did not change",
    (title) => document.title !== title,
    before,
  );
  await held("focus is not on the page heading or the main landmark", () =>
    document.activeElement?.matches("h1, main, [role=main]"),
  );
}

/**
 * The design's named parts: each is on the page as its attribute and has the design's size, in CSS
 * px. A part is { name, width?, height? }. It returns what is wrong, and an empty list passes.
 */
export async function expectParts(page, parts, attribute = "data-part") {
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new Error("browser-kit: parts names nothing");
  }
  return page.evaluate(
    ({ parts, attribute }) => {
      const wrong = [];
      const deep = (root) =>
        [...root.querySelectorAll("*")].flatMap((e) =>
          e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
        );
      for (const part of parts) {
        const found = deep(document).filter((e) =>
          e.matches(`[${attribute}="${CSS.escape(part.name)}"]`),
        );
        if (found.length === 0) wrong.push(`${part.name}: not on the page`);
        for (const element of found) {
          const box = element.getBoundingClientRect();
          for (const side of ["width", "height"]) {
            if (
              part[side] !== undefined &&
              Math.abs(box[side] - part[side]) > 0.5
            ) {
              wrong.push(
                `${part.name}: ${side} is ${Math.round(box[side])}, the design says ${part[side]}`,
              );
            }
          }
        }
      }
      return wrong;
    },
    { parts, attribute },
  );
}

/** What the page shows of each part of the design's list, for a record: the first element's box. */
export async function measureParts(page, parts, attribute = "data-part") {
  return page.evaluate(
    ({ parts, attribute }) => {
      const deep = (root) =>
        [...root.querySelectorAll("*")].flatMap((e) =>
          e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
        );
      return parts.map((part) => {
        const found = deep(document).filter((e) =>
          e.matches(`[${attribute}="${CSS.escape(part.name)}"]`),
        );
        const off = (box) =>
          ["width", "height"].reduce(
            (sum, side) =>
              sum +
              (part[side] === undefined ? 0 : Math.abs(box[side] - part[side])),
            0,
          );
        const box = found
          .map((one) => one.getBoundingClientRect())
          .sort((a, b) => off(b) - off(a))[0];
        return {
          part: part.name,
          found: found.length,
          width: Math.round(box?.width ?? 0),
          height: Math.round(box?.height ?? 0),
        };
      });
    },
    { parts, attribute },
  );
}

/** What the open page's own markup says: headings, status marks, fields and link words. */
export async function marked(page, counts) {
  const said = await page.evaluate(() => {
    const found = [];
    const counted = {
      headings: 0,
      skipped: 0,
      statuses: 0,
      wordless: 0,
      links: 0,
      unsaid_elsewhere: 0,
      here: 0,
    };
    const place = (element) => {
      const parts = [];
      for (
        let at = element;
        at !== null && at !== document.body;
        at = at.parentElement ?? at.getRootNode().host ?? null
      ) {
        if (at.id !== "") {
          parts.unshift(`${at.localName}#${at.id}`);
          break;
        }
        const same = [...at.parentNode.children].filter(
          (c) => c.localName === at.localName,
        );
        const nth =
          same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : "";
        parts.unshift(`${at.localName}${nth}`);
      }
      return parts.join(">");
    };
    const add = (entry, element, what) =>
      found.push({ entry, where: place(element), what });
    const shown = (element) =>
      element.checkVisibility({ visibilityProperty: true });
    const deep = (root) =>
      [...root.querySelectorAll("*")].flatMap((e) =>
        e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
      );
    const all = (selector) =>
      deep(document).filter((e) => e.matches(selector) && shown(e));

    let last = 0;
    for (const heading of all("h1, h2, h3, h4, h5, h6, [role=heading]")) {
      const level =
        Number(
          heading.getAttribute("aria-level") ?? heading.localName.slice(1),
        ) || 2;
      counted.headings += 1;
      if (level > last + 1) {
        counted.skipped += 1;
        add(
          "web-accessibility-3-heading-order",
          heading,
          `level ${level} after level ${last}`,
        );
      }
      last = level;
    }
    for (const status of all("[data-part=status]")) {
      counted.statuses += 1;
      // A colour alone, or an icon with no words.
      if (status.innerText.trim() === "") {
        counted.wordless += 1;
        add(
          "web-accessibility-4-status-words",
          status,
          "a status with no words",
        );
      }
    }
    for (const field of all("input, select, textarea")) {
      if (["hidden", "submit", "button", "reset", "image"].includes(field.type))
        continue;
      if (![...(field.labels ?? [])].some(shown)) {
        add("web-forms-1-field-markup", field, "has no visible label");
      }
      if (field.getAttribute("aria-invalid") !== "true") continue;
      const said = `${field.getAttribute("aria-errormessage") ?? ""} ${field.getAttribute("aria-describedby") ?? ""}`;
      const message = said.split(/\s+/).some((id) => {
        const at = id === "" ? null : field.getRootNode().getElementById(id);
        return at !== null && shown(at) && at.textContent.trim() !== "";
      });
      if (!message)
        add(
          "web-forms-1-field-markup",
          field,
          "is invalid and links no message",
        );
    }
    for (const link of all("a[href]")) {
      const words = (link.getAttribute("aria-label") ?? link.textContent)
        .trim()
        .toLowerCase();
      counted.links += 1;
      // A new tab or window that neither the link's words nor its title speak of.
      const spoken =
        `${words} ${link.textContent} ${link.getAttribute("title") ?? ""}`.toLowerCase();
      if (
        link.target === "_blank" &&
        !/new (tab|window)|opens|external/.test(spoken)
      ) {
        counted.unsaid_elsewhere += 1;
      }
      if (/^(click )?here[.!]?$/.test(words)) {
        counted.here += 1;
        add("web-forms-7-link-words", link, "is labelled here");
      }
    }
    return { found, counted };
  });
  if (counts !== undefined && said?.counted !== undefined)
    Object.assign(counts, said.counted);
  return said?.found;
}

// Each journey helper throws what is wrong, and waits on the page, never on a clock.
const held = async (page, what, check, given) => {
  try {
    await page.waitForFunction(check, given);
  } catch {
    throw new Error(`browser-kit: ${what}`);
  }
};

/** A change that does not move focus is announced: a live region's words change (web.accessibility.10). */
export async function announced(page, act) {
  const live =
    "[role=status], [role=alert], [role=log], [aria-live=polite], [aria-live=assertive]";
  const before = await page.evaluate(
    (live) =>
      [...document.querySelectorAll(live)]
        .map((node) => node.textContent)
        .join("\n"),
    live,
  );
  await act();
  await held(
    page,
    "no live region said the change",
    ([live, before]) => {
      const now = [...document.querySelectorAll(live)]
        .map((node) => node.textContent)
        .join("\n");
      return now !== before && now.trim() !== "";
    },
    [live, before],
  );
}

/**
 * The dialog contract (web.accessibility.11): the opener's press moves focus in, Tab keeps it in,
 * Escape closes it and focus comes back. With `safe`, that control has the first focus
 * (web.forms.6). The opener is a locator.
 */
export async function dialog(page, opener, safe) {
  const modal =
    "dialog:modal, [role=dialog][aria-modal=true], [role=alertdialog][aria-modal=true]";
  await opener.focus();
  await opener.press("Enter");
  const inside = (modal) => document.activeElement?.closest(modal) != null;
  await held(page, "focus did not go into a modal dialog", inside, modal);
  if (safe !== undefined) {
    await held(
      page,
      "the safe choice did not have the focus",
      (safe) => document.activeElement?.matches(safe),
      safe,
    );
  }
  // More presses than a small dialog has controls, so a way out is met.
  for (let press = 0; press < 20; press += 1) {
    await page.keyboard.press("Tab");
    // On the body under a modal the browser holds, the focus is in the browser's own bar.
    const bar = await page.evaluate(
      (modal) =>
        document.activeElement === document.body &&
        document.querySelector(modal)?.matches(":modal") === true,
      modal,
    );
    if (!bar && !(await page.evaluate(inside, modal))) {
      throw new Error("browser-kit: Tab left the dialog");
    }
  }
  await page.keyboard.press("Escape");
  await held(
    page,
    "Escape did not close the dialog",
    (modal) => document.querySelector(modal) === null,
    modal,
  );
  if (!(await opener.evaluate((node) => node === document.activeElement))) {
    throw new Error(
      "browser-kit: focus did not come back to what opened the dialog",
    );
  }
}

/** A submit of what is not valid moves focus to the first such control or the summary (web.forms.2). */
export async function refusedSubmit(page, submit) {
  await submit();
  await held(
    page,
    "focus is not on the first invalid control or the summary",
    () => {
      const first = document.querySelector(
        "[aria-invalid=true], input:invalid, select:invalid, textarea:invalid",
      );
      const at = document.activeElement;
      return (
        (first !== null && at === first) ||
        at?.matches("[role=alert], [data-part=error-summary]")
      );
    },
  );
}

/** A press neither moves nor scales what is pressed (web.layout.6). The target is a locator. */
export async function still(page, target) {
  await page.evaluate(stopMotion);
  let before;
  let after;
  try {
    await target.hover();
    before = await target.boundingBox();
    await page.mouse.down();
    after = await target.boundingBox();
    // Let go elsewhere, so that nothing is clicked.
    await page.mouse.move(0, 0);
    await page.mouse.up();
  } finally {
    // The page's own transitions are back for what a journey does next.
    await page.evaluate(() => window.__moving?.());
  }
  for (const side of ["x", "y", "width", "height"]) {
    if (Math.abs(before[side] - after[side]) > 0.5) {
      throw new Error(`browser-kit: the pressed control's ${side} changed`);
    }
  }
}

// Set before the page's own scripts run, so that the first shift is seen.
export const watchShifts = () => {
  window.__shifts = { score: 0, moved: 0 };
  if (!PerformanceObserver.supportedEntryTypes.includes("layout-shift")) {
    window.__shifts = null;
    return;
  }
  new PerformanceObserver((list) => {
    for (const shift of list.getEntries()) {
      if (shift.hadRecentInput) continue;
      window.__shifts.score += shift.value;
      for (const { previousRect: from, currentRect: to } of shift.sources) {
        const by = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
        window.__shifts.moved = Math.max(window.__shifts.moved, by);
      }
    }
  }).observe({ type: "layout-shift", buffered: true });
};

/** What moved after first paint (web.layout.3). An engine that cannot tell judges nothing. */
export function shiftFindings(shifts) {
  const entry = "web-layout-3-shift";
  if (shifts === null || shifts === undefined) {
    return {
      findings: [],
      notJudged: [{ entry, why: "the browser reports no layout shift" }],
    };
  }
  const findings = [];
  if (shifts.moved > 8)
    findings.push({
      entry,
      where: "document",
      what: "a box moved more than 8 px",
    });
  if (shifts.score > 0.1)
    findings.push({ entry, where: "document", what: "shift score over 0.1" });
  return { findings, notJudged: [] };
}
