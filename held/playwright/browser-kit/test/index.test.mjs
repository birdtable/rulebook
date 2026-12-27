// The entry point with a fake test and a fake page: no browser.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { everyPage, knownList, look } from "../index.mjs";
import { bare, measure, place, thrownAt } from "../look.mjs";

const fakeTest = () => {
  const registered = [];
  const test = (name, details, body) =>
    registered.push({ name, details, body });
  test.describe = (_name, run) => run();
  test.use = () => {};
  return { test, registered };
};

const fakePage = (found = [], status = 200) => ({
  on() {},
  setViewportSize: async () => {},
  emulateMedia: async () => {},
  goto: async () => ({ status: () => status }),
  waitForSelector: async () => {},
  evaluate: async (_fn, given) =>
    given === undefined ? undefined : { found, counted: {} },
});

const config = {
  pages: [{ name: "orders", path: "/orders", ready: "main" }],
  widths: [320],
  themes: ["light"],
  touchWidths: [320],
  entries: ["web-testing-10-console", "web-layout-5-small-target"],
};

const open = async (found, more = {}, status = 200) => {
  const { test, registered } = fakeTest();
  everyPage(test, { ...config, ...more });
  const attached = [];
  const info = {
    attach: async (name, given) => attached.push({ name, ...given }),
  };
  await registered[0].body({ page: fakePage(found, status) }, info);
  return attached;
};

const small = {
  entry: "web-layout-5-small-target",
  where: "button",
  what: "smaller than 24 px",
};

describe("everyPage", () => {
  it("registers a test a case, each marked for the reporter", () => {
    const { test, registered } = fakeTest();
    everyPage(test, config);
    assert.deepEqual(
      registered.map((r) => r.name),
      ["orders default 320 light", "orders default 320 touch light"],
    );
    assert.equal(registered[0].details.annotation.type, "browser-kit");
  });

  it("passes a page with nothing found and attaches its record", async () => {
    const [attached] = await open([]);
    assert.equal(JSON.parse(attached.body).failed, false);
  });

  it("fails on a finding the known list doesn't hold", async () => {
    await assert.rejects(
      open([small]),
      /orders default 320 light web-layout-5-small-target: button/,
    );
  });

  it("passes one the list holds", async () => {
    const known = [
      "orders|default|320|pointer|light|web-layout-5-small-target|button|smaller than 24 px",
    ];
    const [attached] = await open([small], { known });
    assert.equal(JSON.parse(attached.body).findings[0].known, true);
  });

  it("fails where the page does not open", async () => {
    await assert.rejects(open([], {}, 404), /answered 404/);
  });
});

describe("a state", () => {
  it("is before and after, so a step under another name is not left out", () => {
    for (const steps of [async () => {}, { befor: async () => {} }]) {
      const pages = [
        { name: "a", path: "/", ready: "main", states: { empty: steps } },
      ];
      assert.throws(
        () => everyPage(fakeTest().test, { pages }),
        /before, after/,
      );
    }
  });
});

describe("the known list", () => {
  it("is empty where none is named, and fails where its file is not there", () => {
    assert.deepEqual(knownList(undefined), []);
    assert.throws(() => knownList(new URL("./none.json", import.meta.url)));
    assert.throws(() => knownList([1]), /not a list of lines/);
  });
});

describe("what is never quoted", () => {
  it("is an address's query, an error's message and an attribute's value", () => {
    assert.deepEqual(place("https://h/a.js?token=x#y", 3, 7), {
      where: "/a.js",
      at: "3:7",
    });
    assert.deepEqual(place("data:text/javascript,secret"), {
      where: "no script",
    });
    const stack =
      "Error: see http://h/secret:1:2\n    at f (http://h/b.js:4:5)";
    assert.deepEqual(thrownAt(stack), { where: "/b.js", at: "4:5" });
    assert.equal(bare('a[href="/reset?token=x"] > img'), "a[href] > img");
  });
});

describe("measure", () => {
  const run = { touch: false, looks: ["web-accessibility-1-axe"] };

  it("says axe is not judged where none is handed in", async () => {
    const result = await measure(fakePage(), run);
    assert.deepEqual(result.notJudged, [
      { entry: "web-accessibility-1-axe", why: "no axe was handed in" },
    ]);
  });

  it("counts an incomplete check as a finding", async () => {
    class Builder {
      async analyze() {
        return {
          violations: [],
          incomplete: [{ id: "color-contrast", nodes: [{ target: ["p"] }] }],
        };
      }
    }
    const result = await measure(fakePage(), run, Builder);
    assert.equal(result.findings[0].what, "incomplete: color-contrast");
  });
});

describe("a page that draws late", () => {
  const run = {
    width: 320,
    theme: "light",
    path: "/",
    ready: "main",
    looks: ["web-layout-5-small-target"],
  };

  it("is measured once its ready selector shows, and not before", async () => {
    let drawn = false;
    const page = fakePage();
    page.waitForSelector = () =>
      new Promise((done) => setImmediate(() => done((drawn = true))));
    page.evaluate = async (_fn, given) =>
      given === undefined
        ? undefined
        : { found: drawn ? [small] : [], counted: {} };
    const result = await look(page, run, {});
    assert.equal(result.findings.length, 1);
  });

  it("fails the case where it never shows", async () => {
    const page = fakePage();
    page.waitForSelector = async () => {
      throw new Error("timed out");
    };
    await assert.rejects(look(page, run, {}), /timed out/);
  });
});
