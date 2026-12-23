// The list of cases the kit opens: one for each page, state, width and theme,
// and the touch runs beside them. Pure: no browser and no file.

/** The book's widths (web.layout.1), themes, and where axe runs (web.accessibility.1). */
export const defaults = Object.freeze({
  widths: [320, 390, 1440],
  themes: ["light", "dark"],
  touchWidths: [390],
  axeWidths: [390, 1440],
});

/** Each look's entry and the rule it holds. */
export const entries = Object.freeze({
  "web-testing-10-console": "web.testing.10",
  "web-layout-1-sideways-scroll": "web.layout.1",
  "web-layout-1-past-its-box": "web.layout.1",
  "web-layout-1-scroll-box": "web.layout.1",
  "web-layout-5-small-target": "web.layout.5",
  "web-accessibility-1-axe": "web.accessibility.1",
  "web-accessibility-6-clipped-text": "web.accessibility.6",
  "web-accessibility-6-zoom-off": "web.accessibility.6",
  "web-accessibility-3-heading-order": "web.accessibility.3",
  "web-accessibility-4-status-words": "web.accessibility.4",
  "web-forms-1-field-markup": "web.forms.1",
  "web-forms-7-link-words": "web.forms.7",
  "web-layout-3-shift": "web.layout.3",
  "web-layout-2-long-text": "web.layout.2",
  "web-layout-6-press": "web.layout.6",
  "web-accessibility-12-handlers": "web.accessibility.12",
});

const layout = [
  "web-layout-1-sideways-scroll",
  "web-layout-1-past-its-box",
  "web-layout-1-scroll-box",
];

const list = (value, fallback, name) => {
  const given = value ?? fallback;
  if (!Array.isArray(given) || given.length === 0) {
    throw new Error(`browser-kit: ${name} names nothing`);
  }
  return given;
};

const unique = (names, what) => {
  const seen = new Set();
  for (const name of names) {
    // A name is a part of a finding's key, which is split at this mark.
    if (typeof name !== "string" || name === "" || name.includes("|")) {
      throw new Error(`browser-kit: ${what} needs a name without "|"`);
    }
    if (seen.has(name))
      throw new Error(`browser-kit: ${what} ${name} is named twice`);
    seen.add(name);
  }
};

const looksAt = (on, width, touch, axeWidths) => {
  const looks = ["web-testing-10-console"];
  looks.push("web-layout-6-press");
  if (touch) looks.push("web-layout-5-small-target");
  else {
    // The narrowest width is where long text is tried (web.layout.2).
    if (width === 320) looks.push("web-layout-2-long-text");
    looks.push("web-accessibility-12-handlers");
    looks.push(...layout, "web-layout-5-small-target");
    looks.push(
      "web-accessibility-6-clipped-text",
      "web-accessibility-6-zoom-off",
    );
    looks.push(
      "web-accessibility-3-heading-order",
      "web-accessibility-4-status-words",
      "web-forms-1-field-markup",
      "web-forms-7-link-words",
      "web-layout-3-shift",
    );
    if (axeWidths.includes(width)) looks.push("web-accessibility-1-axe");
  }
  return looks.filter((entry) => on.includes(entry));
};

/**
 * The cases of a project's config. It throws where the config would leave
 * nothing looked at: no page, no width, no theme, or an entry nobody knows.
 */
export function cases(config) {
  const pages = list(config.pages, undefined ?? [], "pages");
  const widths = list(config.widths, defaults.widths, "widths");
  const themes = list(config.themes, defaults.themes, "themes");
  const touchWidths = config.touchWidths ?? defaults.touchWidths;
  const axeWidths = config.axeWidths ?? defaults.axeWidths;
  const on = list(config.entries, Object.keys(entries), "entries");
  for (const entry of on) {
    if (!Object.hasOwn(entries, entry)) {
      throw new Error(`browser-kit: no entry is called ${entry}`);
    }
  }
  unique(
    pages.map((page) => page.name),
    "a page",
  );
  // A list that leaves an entry that is on never looked at is no way to switch
  // it off: the entries are.
  const axe = on.includes("web-accessibility-1-axe");
  if (axe && !widths.some((width) => axeWidths.includes(width))) {
    throw new Error("browser-kit: axeWidths names none of the widths");
  }
  if (on.includes("web-layout-5-small-target") && touchWidths.length === 0) {
    throw new Error("browser-kit: touchWidths names nothing");
  }

  const out = [];
  for (const page of pages) {
    const states = Object.entries(page.states ?? { default: null });
    if (states.length === 0) {
      throw new Error(`browser-kit: page ${page.name} names no state`);
    }
    unique(
      states.map(([name]) => name),
      "a state",
    );
    for (const [state, steps] of states) {
      // A step under another name would be left out, and the state not set up.
      const odd =
        steps !== null &&
        (typeof steps !== "object" ||
          Object.keys(steps).some(
            (key) => !["before", "after", "ready"].includes(key),
          ));
      if (odd) {
        throw new Error(
          `browser-kit: state ${state} is { before, after, ready } or null`,
        );
      }
      // An empty page passes every look, so each says what shows it is drawn.
      const ready = steps?.ready ?? page.ready;
      if (typeof ready !== "string" || ready === "") {
        throw new Error(
          `browser-kit: page ${page.name} names no ready selector`,
        );
      }
      const runs = [
        ...widths.map((width) => ({ width, touch: false })),
        ...touchWidths.map((width) => ({ width, touch: true })),
      ];
      for (const { width, touch } of runs) {
        const looks = looksAt(on, width, touch, axeWidths);
        for (const theme of themes) {
          out.push({
            name: `${page.name} ${state} ${width}${touch ? " touch" : ""} ${theme}`,
            page: page.name,
            path: page.path,
            ready,
            state,
            before: steps?.before,
            after: steps?.after,
            width,
            theme,
            touch,
            looks,
          });
        }
      }
    }
  }
  return out;
}
