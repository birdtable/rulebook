// A journey's words on a refused form, a copy control and a destructive action.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { attach } from "./record.mjs";
import { fields } from "./looks.mjs";

// Set in the page by each journey that reads it: every element, open shadow roots walked.
const walk = () => {
  window.__deep = (root = document) =>
    [...root.querySelectorAll("*")].flatMap((e) =>
      e.shadowRoot ? [e, ...window.__deep(e.shadowRoot)] : [e],
    );
  window.__focused = () => {
    let at = document.activeElement;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    return at;
  };
};

// A read of the page, or nothing where the press loaded another page under it.
const across = async (page, read) => {
  try {
    return await read();
  } catch (error) {
    if (!/context was destroyed|because of a navigation/i.test(error.message))
      throw error;
    await page.waitForLoadState();
    return undefined;
  }
};

// Said in the test's report: a record's form has no key for it.
const loadedAnew = async (page, info, mark) => {
  const gone = await across(page, () =>
    page.evaluate((mark) => window[mark] === undefined, mark),
  );
  if (gone !== false)
    info.annotations?.push({
      type: "browser-kit",
      description: "the press loaded another page",
    });
};

// A box or a radio is what it is ticked to, any other field its value.
const values = (page) =>
  page.evaluate(() =>
    window
      .__deep()
      .filter((e) => e.matches("input, textarea, select"))
      .map((field) =>
        field.type === "checkbox" || field.type === "radio"
          ? field.checked
            ? "ticked"
            : ""
          : field.value,
      ),
  );

const viewOf = async (page, where) => ({
  ...where,
  width: page.viewportSize().width,
  ...(await page.evaluate(() => ({
    theme: matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light",
    pointer: matchMedia("(pointer: coarse)").matches ? "coarse" : "fine",
  }))),
});

/**
 * A submit of what is not valid. The journey has typed already; `form` is the label the project's
 * list of forms has, `where` is { page, state } as the config names the refused state.
 */
export async function seenRefusedSubmit(
  page,
  info,
  form,
  where,
  submit,
  { timeout = 1000 } = {},
) {
  await page.evaluate(walk);
  const typed = await values(page);
  await submit();
  // A refusal that comes later, as from a server, is waited for up to the bound.
  let counted;
  const until = Date.now() + timeout;
  do {
    counted = await across(page, () => fields(page));
  } while (counted?.invalid === 0 && Date.now() < until);
  // Another page came under the read: it is read as it came.
  counted ??= await fields(page);
  await loadedAnew(page, info, "__deep");
  // Again: a refusal from a server can have loaded the page anew.
  await page.evaluate(walk);
  const after = await values(page);
  const focus = await page.evaluate(() => {
    const first = window
      .__deep()
      .find((e) =>
        e.matches(
          "[aria-invalid=true], input:invalid, select:invalid, textarea:invalid",
        ),
      );
    const at = window.__focused();
    if (first !== undefined && at === first) return "first-invalid";
    return at?.matches("[data-part=error-summary]") ? "summary" : "other";
  });
  const lost = typed.filter(
    (value, i) => value !== "" && after[i] === "",
  ).length;
  await attach(info, [
    { item: "refused-submit", form, invalid: counted.invalid, focus },
    {
      item: "field-look",
      ...(await viewOf(page, where)),
      ...counted,
      value_lost: lost,
    },
  ]);
}

/**
 * Two presses of a copy control, one with a clipboard that takes the text and one that refuses it.
 * What was said is read from the page's live regions, in English words.
 */
export async function seenCopy(
  page,
  info,
  control,
  press,
  { timeout = 1000 } = {},
) {
  await page.evaluate(walk);
  const items = [];
  for (const clipboard of ["works", "refused"]) {
    await page.evaluate((works) => {
      const live = "[role=status], [role=alert], [aria-live]";
      const spoke = new Set();
      const note = (node) => {
        const element = node instanceof Element ? node : node.parentElement;
        const region = element?.closest(live);
        if (region) spoke.add(region);
        for (const under of element?.querySelectorAll(live) ?? [])
          spoke.add(under);
      };
      window.__watched?.disconnect();
      window.__watched = new MutationObserver((changes) => {
        for (const change of changes) {
          if (change.type === "characterData") note(change.target);
          else {
            // The region the change is in, and what was added: not every region under its parent.
            const region = change.target.closest?.(live);
            if (region && change.addedNodes.length > 0) spoke.add(region);
            for (const node of change.addedNodes) note(node);
          }
        }
      });
      const all = { subtree: true, childList: true, characterData: true };
      window.__watched.observe(document.documentElement, all);
      for (const element of window.__deep())
        if (element.shadowRoot)
          window.__watched.observe(element.shadowRoot, all);
      window.__spoke = spoke;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () =>
            works ? Promise.resolve() : Promise.reject(new Error("refused")),
        },
      });
    }, clipboard === "works");
    await press();
    let said = "nothing";
    const until = Date.now() + timeout;
    do {
      const words = await page.evaluate(() =>
        [...window.__spoke].map((node) => node.textContent).join(" "),
      );
      if (/fail|could ?n.t|not copied|unable/i.test(words)) said = "failed";
      else if (/copied/i.test(words)) said = "copied";
    } while (said === "nothing" && Date.now() < until);
    items.push({ item: "copy-press", control, clipboard, said });
  }
  await attach(info, items);
}

/**
 * A destructive action. `press` starts it; `safe` is the selector of the choice that keeps things,
 * `confirm` presses the other one, `undo` is the selector of what takes it back. Whether it can be
 * taken back is the project's word.
 */
export async function seenDestructive(
  page,
  info,
  action,
  press,
  { reversible, safe, confirm, undo, timeout = 1000 },
) {
  await page.evaluate(walk);
  const open = () => {
    window.__questions = () =>
      window.__deep().filter(
        (e) =>
          e.matches("dialog[open], [role=dialog], [role=alertdialog]") &&
          e.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          }),
      );
    window.__before = new Set(window.__questions());
  };
  await page.evaluate(open);
  await press();
  let asked;
  const until = Date.now() + timeout;
  do {
    asked = await across(page, () =>
      page.evaluate(() =>
        // A press that loaded another page brought no dialog.
        (window.__questions?.() ?? []).some((e) => !window.__before.has(e)),
      ),
    );
  } while (asked === false && Date.now() < until);
  asked = asked === true;
  await loadedAnew(page, info, "__before");
  const onSafe =
    asked &&
    safe !== undefined &&
    (await page.evaluate(
      (safe) => window.__focused()?.matches(safe) === true,
      safe,
    ));
  if (asked) await confirm?.();
  const offered = undo !== undefined && (await page.locator(undo).isVisible());
  await attach(info, [
    {
      item: "destructive-action",
      action,
      reversible,
      asked,
      undo: offered,
      focus: onSafe ? "safe" : "other",
    },
  ]);
}

/** A corpus list's plants: one a line, its name and the rule it plants against. */
export function plants(bytes) {
  const list = bytes
    .toString("utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => line.split(/\s+/));
  const names = new Set(list.map(([plant]) => plant));
  if (list.some((words) => words.length !== 2) || names.size !== list.length) {
    throw new Error(
      "browser-kit: a corpus line is not one plant, named once, and its rule",
    );
  }
  return list.map(([plant, rule]) => ({ plant, rule }));
}

/**
 * The shared corpus (web.accessibility.16). `path` is the list as the project tracks it and `file`
 * where it is read. `tried` is called for each plant and says { caught, instruction }: whether a
 * check caught it, and whether an instruction stands for it where none does.
 */
export async function seenCorpus(info, path, file, tried) {
  const bytes = readFileSync(file);
  const list = plants(bytes);
  const items = [
    {
      item: "plant-corpus",
      path,
      file: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
      plants: list.length,
    },
  ];
  for (const { plant, rule } of list) {
    const { caught, instruction } = await tried(plant, rule);
    items.push({ item: "corpus-plant", plant, rule, caught, instruction });
  }
  await attach(info, items);
}
