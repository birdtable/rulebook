// The kit's one entry point: a project's spec file calls everyPage with
// Playwright's test and its own config.
import { readFileSync } from "node:fs";
import { listen, measure } from "./look.mjs";
import { stopMotion, watchHandlers } from "./looks.mjs";
import { heldParts } from "./record.mjs";
import { cases } from "./matrix.mjs";
import { measureParts, watchShifts } from "./rules.mjs";
import { attachment, failure, judge, record } from "./report.mjs";

/** The known list: an array, or a JSON file of one. A file that is not there fails. */
export function knownList(known) {
  if (known === undefined) return [];
  const list = Array.isArray(known)
    ? known
    : JSON.parse(readFileSync(known, "utf8"));
  if (!Array.isArray(list) || list.some((line) => typeof line !== "string")) {
    throw new Error("browser-kit: the known list is not a list of lines");
  }
  return list;
}

const partsCase = (run, parts) =>
  !run.touch && run.theme === "light" && run.width === (parts.width ?? 390);

/** Opens one case and says what was found there. */
export async function look(page, run, config, ready) {
  const said = listen(page);
  await page.setViewportSize({ width: run.width, height: 900 });
  await page.emulateMedia({
    colorScheme: run.theme === "dark" ? "dark" : "light",
  });
  // The state's answers are set up before the page is opened.
  await run.before?.(page);
  // From the first paint, so that the shift is read on the page as it is measured.
  await page.addInitScript?.(stopMotion);
  if (run.looks.includes("web-layout-3-shift"))
    await page.addInitScript(watchShifts);
  if (run.looks.includes("web-accessibility-12-handlers"))
    await page.addInitScript(watchHandlers);
  const response = await page.goto(run.path);
  if (response !== null && response.status() >= 400) {
    throw new Error(`browser-kit: the page answered ${response.status()}`);
  }
  await config.theme?.(page, run.theme);
  await run.after?.(page);
  // Nothing is measured before this shows: a page that never does was not opened.
  await page.waitForSelector(run.ready);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // What must see the page before a look changes it.
  await ready?.();
  const measured = await measure(page, run, config.axe);
  // Read last, so what measuring set off is heard too.
  const heard = said.filter((finding) => run.looks.includes(finding.entry));
  return {
    findings: [...heard, ...measured.findings],
    notJudged: measured.notJudged,
    items: measured.items,
  };
}

/** One Playwright test for each page, state, width and theme. */
export function everyPage(test, config) {
  const all = cases(config);
  // The design's parts are measured in every state at one width, light, with a pointer.
  const parts = config.parts;
  const bytes =
    parts === undefined ? undefined : readFileSync(parts.file ?? parts.path);
  const wanted =
    bytes === undefined ? [] : heldParts(JSON.parse(bytes.toString("utf8")));
  if (parts !== undefined && !all.some((run) => partsCase(run, parts))) {
    throw new Error("browser-kit: no case is opened at the parts' width");
  }
  const known = knownList(config.known);
  const register = (run) =>
    test(
      run.name,
      {
        annotation: {
          type: attachment,
          description: JSON.stringify([run.page, run.state]),
        },
      },
      async ({ page }, info) => {
        let measured;
        const { findings, notJudged, items } = await look(
          page,
          run,
          config,
          async () => {
            if (bytes !== undefined && partsCase(run, parts)) {
              measured = await measureParts(page, wanted);
            }
          },
        );
        const result = judge(run, findings, notJudged, known);
        await info.attach(attachment, {
          body: JSON.stringify({
            ...record(run, findings, result),
            items: [
              ...items,
              ...["overlay", "form", "action"].flatMap((one) =>
                config[`${one}s`]
                  ? [{ item: `${one}-list`, [`${one}s`]: config[`${one}s`] }]
                  : [],
              ),
            ],
            ...(measured && {
              parts: {
                path: parts.path,
                list: bytes.toString("utf8"),
                looks: measured,
              },
            }),
          }),
          contentType: "application/json",
        });
        for (const stale of result.stale) {
          console.log(
            `browser-kit: no longer found, take it off the list: ${stale}`,
          );
        }
        // A recorded run ends well when it could look: what it saw is judged from the record.
        if (config.judge !== false && result.failed)
          throw new Error(failure(run, result));
      },
    );

  all.filter((run) => !run.touch).forEach(register);
  const touch = all.filter((run) => run.touch);
  if (touch.length > 0) {
    test.describe("touch", () => {
      test.use({ hasTouch: true });
      touch.forEach(register);
    });
  }
}
