// The looks that need the page and, for three of them, a mark of the project's own: fields, presses,
// long text and click handlers. Each returns what a record holds and what a test says.

// A short path by tag and place, from the nearest id that was written by hand: no text of the
// page, and never longer than a label may be.
const place = `(element) => {
  const parts = [];
  for (let at = element; at !== null && at !== document.body; at = at.parentElement ?? at.getRootNode().host ?? null) {
    if (at.id !== "" && !/^[:«]|\\d{3}/.test(at.id)) {
      parts.unshift(at.localName + "#" + at.id);
      break;
    }
    const same = [...(at.parentNode?.children ?? [])].filter((c) => c.localName === at.localName);
    parts.unshift(same.length > 1 ? at.localName + ":nth-of-type(" + (same.indexOf(at) + 1) + ")" : at.localName);
    if (parts.length === 4) break;
  }
  return (parts.join(">") || element.localName).slice(-200);
}`;

/**
 * Switches transitions and animations off, so that a box is read where it ends up. It adopts a
 * style sheet, in the document and each open shadow root: no node is added. It runs in the page,
 * before the page's own scripts or later, and as often as wanted.
 */
export const stopMotion = () => {
  if (window.__still === undefined) {
    const sheet = new CSSStyleSheet();
    // Declarations marked important in a layer beat those outside one.
    sheet.replaceSync(
      "@layer browser-kit-still { *, *::before, *::after { transition: none !important; " +
        "animation-duration: 0s !important; animation-delay: 0s !important; " +
        "animation-iteration-count: 1 !important; scroll-behavior: auto !important; } }",
    );
    const adopt = (root) => {
      if (!root.adoptedStyleSheets.includes(sheet))
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    };
    const every = (root) => {
      adopt(root);
      for (const element of root.querySelectorAll("*"))
        if (element.shadowRoot) every(element.shadowRoot);
    };
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (...given) {
      const root = attach.apply(this, given);
      adopt(root);
      return root;
    };
    window.__still = () => {
      sheet.disabled = false;
      every(document);
    };
    window.__moving = () => {
      sheet.disabled = true;
    };
  }
  window.__still();
};

/** Set before the page's own scripts run: which elements were given a click or a key handler. */
export const watchHandlers = () => {
  const add = EventTarget.prototype.addEventListener;
  window.__handlers = { click: new Set(), key: new Set() };
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (this instanceof Element) {
      if (type === "click") window.__handlers.click.add(this);
      if (type === "keydown" || type === "keyup")
        window.__handlers.key.add(this);
    }
    return add.call(this, type, ...rest);
  };
};

/** What has a click handler, and of that what takes no focus and what has no key. */
export async function handlers(page) {
  return page.evaluate((place) => {
    const at = eval(place);
    const heard = window.__handlers;
    const counted = { handlers: 0, unfocusable: 0, keyless: 0 };
    const findings = [];
    const add = (element, what) =>
      findings.push({
        entry: "web-accessibility-12-handlers",
        where: at(element),
        what,
      });
    const deep = (root) =>
      [...root.querySelectorAll("*")].flatMap((e) =>
        e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
      );
    // react-dom marks the node it hangs every listener on, and gives an element with an onClick
    // an empty onclick: the real handlers are out of sight.
    const has = (node, start) =>
      Object.keys(node).some((key) => key.startsWith(start));
    const delegated = (element) =>
      has(element, "__reactProps$") &&
      /^function\s*[\w$]*\(\)\s*\{\s*\}$/.test(String(element.onclick));
    for (const element of deep(document.body)) {
      if (has(element, "_reactListening")) continue;
      if (
        !(heard.click.has(element) || element.onclick !== null) ||
        !element.checkVisibility()
      )
        continue;
      counted.handlers += 1;
      // A button and a link take focus and Enter by themselves.
      const native = element.matches(
        "button, a[href], input, select, textarea, summary",
      );
      const tab = element.getAttribute("tabindex");
      if (!native && !(tab !== null && Number(tab) >= 0)) {
        counted.unfocusable += 1;
        add(element, "has a click handler and takes no focus");
      }
      const keyed =
        heard.key.has(element) ||
        element.onkeydown !== null ||
        element.onkeyup !== null;
      // Where the click is delegated, so is the key: it can't be seen either way.
      if (!native && !keyed && !delegated(element)) {
        counted.keyless += 1;
        add(element, "has a click handler and no key");
      }
    }
    return { counted, findings };
  }, place);
}

/**
 * The fields and what their markup says. What was typed and lost can't be seen on a page that was
 * not typed into: `lost` comes from a journey that did.
 */
export async function fields(page) {
  return page.evaluate(() => {
    const counted = {
      fields: 0,
      unlabelled: 0,
      wrong_type: 0,
      unlinked_hint: 0,
      invalid: 0,
      no_message: 0,
      no_summary: 0,
    };
    const shown = (element) =>
      element.checkVisibility({ visibilityProperty: true });
    const deep = (root) =>
      [...root.querySelectorAll("*")].flatMap((e) =>
        e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
      );
    const every = (selector) =>
      deep(document).filter((e) => e.matches(selector));
    const all = [...every("input, select, textarea")].filter(
      (field) =>
        !["hidden", "submit", "button", "reset", "image"].includes(
          field.type,
        ) && shown(field),
    );
    const linked = (field) =>
      `${field.getAttribute("aria-errormessage") ?? ""} ${field.getAttribute("aria-describedby") ?? ""}`
        .split(/\s+/)
        .flatMap((id) =>
          id === "" ? [] : [field.getRootNode().getElementById(id)],
        )
        .filter((node) => node !== null);
    const wanted = [
      [/e-?mail/, "email"],
      [/phone|\btel\b/, "tel"],
      [/\burl\b|website/, "url"],
      [/passw/, "password"],
    ];
    const forms = new Set();
    for (const field of all) {
      counted.fields += 1;
      if (![...(field.labels ?? [])].some(shown)) counted.unlabelled += 1;
      const names =
        `${field.name} ${field.id} ${field.getAttribute("autocomplete") ?? ""}`.toLowerCase();
      const want = wanted.find(([pattern]) => pattern.test(names));
      if (
        field.localName === "input" &&
        [
          "text",
          "search",
          "email",
          "tel",
          "url",
          "password",
          "number",
        ].includes(field.type) &&
        want !== undefined &&
        field.type !== want[1]
      )
        counted.wrong_type += 1;
      if (field.getAttribute("aria-invalid") !== "true") continue;
      counted.invalid += 1;
      forms.add(field.form);
      if (
        !linked(field).some(
          (node) => shown(node) && node.textContent.trim() !== "",
        )
      )
        counted.no_message += 1;
    }
    const described = new Set(all.flatMap(linked));
    counted.unlinked_hint = every("[data-part=hint]").filter(
      (hint) => shown(hint) && !described.has(hint),
    ).length;
    for (const form of forms) {
      const summary =
        (form ?? document).querySelector("[data-part=error-summary]") ??
        every("[data-part=error-summary]")[0] ??
        null;
      if (summary === null || !shown(summary)) counted.no_summary += 1;
    }
    return counted;
  });
}

export const fieldFindings = (counted) =>
  [
    "unlabelled",
    "wrong_type",
    "unlinked_hint",
    "no_message",
    "no_summary",
    "value_lost",
  ]
    .filter((key) => counted[key] > 0)
    .map((key) => ({
      entry: "web-forms-1-field-markup",
      where: "document",
      what: `fields: ${key.replaceAll("_", " ")}`,
    }));

const pressable =
  "a[href], button, input[type=button], input[type=submit], input[type=reset], summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=switch], [role=checkbox], [role=radio]";

/**
 * Whether the pointer can reach a control where it is: not behind an open dialog, off the screen or
 * with `pointer-events: none`. A hover would wait for such a control until the test ran out of time.
 */
const takesPointer = (node) => {
  node.scrollIntoView({
    block: "center",
    inline: "center",
    behavior: "instant",
  });
  const box = node.getClientRects()[0];
  if (box === undefined) return false;
  let hit = node
    .getRootNode()
    .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  while (hit && hit !== node) {
    hit = hit.assignedSlot ?? hit.parentNode ?? hit.host;
  }
  return hit === node;
};

/**
 * Holds the mouse down on each control and reads its box before and during. It lets go elsewhere,
 * so that nothing is clicked.
 */
export async function presses(page) {
  const controls = page.locator(pressable).filter({ visible: true });
  const seen = [];
  // Handles, not places in the list: a control that hides would move the next one into its place.
  for (const control of await controls.elementHandles()) {
    // First, since it also answers for one that has left the page, which the next would throw on.
    if (!(await control.evaluate(takesPointer))) continue;
    if (await control.isDisabled()) continue;
    // A control that something covers only once the pointer is on it is left out too.
    const reached = await control.hover({ timeout: 1000 }).then(
      () => true,
      () => false,
    );
    if (!reached) continue;
    const before = await control.boundingBox();
    if (before === null) continue;
    // Read first: a control that hides when pressed is no longer the one at this place.
    const name = await control.evaluate(eval(place));
    await page.mouse.down();
    const after = await control.boundingBox();
    await page.mouse.move(0, 0);
    await page.mouse.up();
    // One that goes away under the press has no box to compare.
    if (after === null) continue;
    const most = (...sides) =>
      Math.round(
        Math.max(...sides.map((side) => Math.abs(before[side] - after[side]))),
      );
    seen.push({
      control: name,
      moved_px: most("x", "y"),
      resized_px: most("width", "height"),
    });
  }
  return seen;
}

const long = "Averylongunbrokenwordthatmustwraporscroll ".repeat(3).trim();

/**
 * Fills every place the project marked `data-long` with long text, and says whether the page holds
 * it. It changes the page: call it last.
 */
export async function lengthen(page) {
  return page.evaluate((long) => {
    const deep = (root) =>
      [...root.querySelectorAll("*")].flatMap((e) =>
        e.shadowRoot ? [e, ...deep(e.shadowRoot)] : [e],
      );
    const marked = deep(document)
      .filter((e) => e.matches("[data-long]"))
      .filter((node) => node.checkVisibility());
    let lengthened = 0;
    for (const node of marked) {
      if (node.matches("input, textarea")) node.value = long;
      else if (node.childElementCount === 0) node.textContent = long;
      else continue;
      lengthened += 1;
    }
    const root = document.scrollingElement;
    const over = root.scrollWidth > root.clientWidth + 1;
    return { slots: marked.length, lengthened, over };
  }, long);
}
