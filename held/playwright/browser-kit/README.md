# browser-kit

Opens a project's pages in each state, width and theme, with Playwright Test, and says what is wrong
there. It imports no package: the project's spec imports Playwright Test and axe
(`@axe-core/playwright`) and hands them in.

## Using it

Copy this folder beside the project's Playwright config. One spec file of the project's:

    import AxeBuilder from "@axe-core/playwright";
    import { test } from "@playwright/test";
    import { everyPage } from "../browser-kit/index.mjs";

    everyPage(test, {
      axe: AxeBuilder,
      pages: [
        { name: "orders", path: "/orders", ready: "main table",
          states: {
            default: null,
            empty: { before: (page) => page.route("**/api/orders", (r) => r.fulfill({ json: [] })) },
            menu: { after: (page) => page.getByRole("button", { name: "Menu" }).click() },
          } },
      ],
      known: new URL("./browser-known.json", import.meta.url),
    });

`before` sets the state's answers up before the page is opened; `after` acts in the open page. Both
wait on an element, never on a clock. The base address and the server are the project's Playwright
config, which also names the reporter that writes the one file:

    reporter: [["list"], ["./browser-kit/report.mjs", { out: "browser-kit-made/findings.json" }]],

Keep `browser-kit-made/` out of git.

| key           | default                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `widths`      | 320, 390, 1440                                                                |
| `themes`      | light, dark (the browser's colour scheme)                                     |
| `theme`       | none; `(page, name)` where the project switches theme by a class or a setting |
| `touchWidths` | 390, each opened once more with touch                                         |
| `axeWidths`   | 390, 1440                                                                     |
| `entries`     | all of the table below                                                        |
| `known`       | none; an array of lines, or a JSON file of one                                |

Each page names `ready`, a selector that must be visible before anything is measured, and a state
may name its own beside `before` and `after`: an empty page would pass every look. Without one the
config is refused, and a case whose selector doesn't show in time fails as not opened. An `axeWidths` with none of the widths, or an empty
`touchWidths`, is refused while its entry is on: `entries` is how one is switched off. The made
file says under `ran` which widths, themes and entries the run covered.

## Entries

| entry                              | rule                | a finding is                                              |
| ---------------------------------- | ------------------- | --------------------------------------------------------- |
| `web-testing-10-console`           | web.testing.10      | a thrown error, an unhandled rejection or a console error |
| `web-layout-1-sideways-scroll`     | web.layout.1        | the page is wider than the window                         |
| `web-layout-1-past-its-box`        | web.layout.1        | an element in the flow passes its parent's box            |
| `web-layout-1-scroll-box`          | web.layout.1        | a box that scrolls sideways takes no focus or has no name |
| `web-layout-5-small-target`        | web.layout.5        | a control under 24 by 24 px, under 44 by 44 px with touch |
| `web-accessibility-1-axe`          | web.accessibility.1 | an axe violation, or a check axe could not finish         |
| `web-accessibility-6-clipped-text` | web.accessibility.6 | a box cuts its text off once WCAG 1.4.12 spacing is set   |
| `web-accessibility-6-zoom-off`     | web.accessibility.6 | the viewport stops zoom                                   |

`entries` also takes `web-layout-2-long-text`, `web-layout-6-press`, `web-layout-3-shift`,
`web-accessibility-3-heading-order`, `web-accessibility-4-status-words`,
`web-accessibility-12-handlers`, `web-forms-1-field-markup` and `web-forms-7-link-words`.

A link inside a sentence is left out at both sizes, as WCAG 2.5.8's inline exception has it.
No finding quotes an error's message or a text of the page. An entry that could not be judged, as
axe where none is handed in, fails the run. A journey takes Playwright's `page` from its own test.

## In a journey

`rules.mjs` holds two looks a journey calls itself. `routeChange(page, () => page.click(link))` holds a
route change to a new document title and focus on the heading or the main landmark (react.routing.9).
`expect(await expectParts(page, [{ name: "topbar", height: 48 }])).toEqual([])` holds the design's
named parts, by `data-part`, to its sizes (web.parts.17).

A rule's pair that needs such a look holds its page and, beside it, `journey.json` or `parts.json`.
`holdPair(page, folder)` of `pair.mjs` runs one side: it throws for a bad side and returns for a good one.

## The known list

A run fails on a finding the list doesn't hold, and names each line of the list it no longer finds.
The list only shrinks: whether it grew is another check's to see. A line is

    page|state|width|pointer or touch|theme|entry|where|what

and the made file gives it as `key`. A second finding of the same line in one case ends `#2`, the next
`#3`. A bundle named by its hash moves its console lines at each build, so they fail as new ones. A line that names a page or state the config no longer has is
never named as stale.

## Not judged here

- A control the pointer can't reach, as one behind an open dialog, off the screen or with
  `pointer-events: none`, is not pressed, and one that goes away under the press is not read.
- A table that is wider than its place and is not given its own scrolling box is seen only where it
  passes a box or the window.
- What is placed by hand (`absolute`, `fixed`), pseudo elements, frames and closed shadow roots are
  not measured. Open shadow roots are walked.
- The design's parts are measured at one width only, the config's `parts.width`, 390 if it names none.
- Transitions and CSS animations are switched off while a page is looked at, and from its first
  paint, so that the shift is read on that page. What a script animates, and an inline
  `!important`, still move. `still()` gives the page its transitions back once it has read; a page
  that waits for a `transitionend` while it is looked at waits in vain.
- A journey that sees its press load another page says so in the test's report; the record has no
  line for it.
- The kit takes nothing out of a page. Two looks write to it, and come after those that read it as
  the state left it: the raised spacing (a style it takes back) and the long text (which stays).
  The presses come after both, since a press runs the page's own handlers.
- Click handlers a framework hangs on its root are out of sight: React's `onClick` is counted
  where the element takes no focus, and whether it has a key is not judged.
- A control drawn with `opacity: 0` and no label, as a row's button shown on hover, is not measured.
- A part of the design's list names a width, a height or both, in whole px: a list with neither, or a
  fraction, is refused before the first page opens.
- A scrolling box's name is its `aria-label`, `aria-labelledby` or `title`.
- The targets are elements and roles that say they are controls, not a `div` with a click handler.
- The 2.5.8 spacing exception is not applied.
- web.layout.1's row count in a wide table's box, and web.accessibility.1's half about stories.
- A spec of the project's own that doesn't go through `everyPage` is not watched.
- An element is named by tag and place from the nearest id, so moving it changes its line. The rules
  of `rules.mjs` take any id, a generated one too, so such a finding changes when the id does.
  `look.mjs` and `looks.mjs` pass over an id that starts with `:` or `«` or holds three digits in a row.
  A look that keeps the last four parts of that path can name two controls alike.

## Tests

`node --test test/<name>.test.mjs` for the list of cases, the report and the entry point. What needs
a browser is `test/pages.spec.mjs`, on the two pages in `test/pages/`.

## The recorded run

With the reporter's `record` option the run also writes `record.jsonl`: one line about the run, then
one line an item. An item is what was seen; the judging is the reader's. Every form is in the table
`forms` in `record.mjs`, and an item that doesn't fit its form is not written.

```js
reporter: [
  [
    "<kit>/report.mjs",
    { out: "made/findings.json", record: "made/{project}/record.jsonl" },
  ],
];
```

`{project}` gives each Playwright project its own record. The commit is the option `commit`, else
`git rev-parse HEAD`. A recorded run that only has to look sets `judge: false`, so a finding doesn't
fail the test.

On GitHub Actions the step that records passes the check run's number, or the run fails:

```yaml
env:
  GRAGAS_CHECK_RUN: ${{ job.check_run_id }}
```

| Item                                                                                                                    | Written from                                                 |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `page-state`                                                                                                            | the config's pages and states                                |
| `spacing-look`, `viewport-meta`, `target-look`, `scroll-look`, `outline-look`, `status-look`, `link-look`, `shift-look` | the sweep's looks, each with its entry on                    |
| `contrast-look`                                                                                                         | the sweep, where axe is handed in                            |
| `design-list`, `design-part`, `part-look`                                                                               | the config's `parts`: `{ path, file, width }`                |
| `route-change`, `notice-seen`, `overlay-probe`                                                                          | `seenRouteChange`, `seenNotice`, `seenOverlay` in a journey  |
| `overlay-list`                                                                                                          | the config's `overlays`                                      |

- A link "opens elsewhere" here when it has `target="_blank"`; it says so with "new tab", "new window",
  "opens" or "external" in its words or title.
- A wide table's box "says how many rows" when its name or the table's caption holds a number.
- `seenNotice` needs `page.clock.install()` before the page is opened, when it moves the clock.

More items, and what writes each:

- The sweep: `field-look` (a field is one the markup says; a hint is `data-part=hint`), `control-count` and
  `press-look`, `long-text-look` (the places marked `data-long`), `handler-look` (handlers given to an
  element by `addEventListener` or its own property; one a framework hangs higher up is not seen).
- A journey of `journeys.mjs`: `seenRefusedSubmit` (`refused-submit`, and the `field-look` of what was
  typed), `seenCopy` (`copy-press`), `seenDestructive` (`destructive-action`).
- The config: `forms` and `actions` (`form-list`, `action-list`).

- The corpus (`seenCorpus`, `plant-corpus` and `corpus-plant`): a list of `plant rule` lines the project
  tracks; the journey says of each whether a check caught it or an instruction stands for it.

`test/record/` has made-up pages in pairs. From there:
`playwright test -c playwright.config.mjs`, then `node told-apart.mjs` and `node more.mjs`.
`BROWSER_KIT_PLAYWRIGHT` names another `playwright/test` than `@playwright/test`.
