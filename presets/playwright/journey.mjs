// What every journey imports in place of @playwright/test. A console error or
// warning, an uncaught error and a secret-shaped value on the console each fail
// the journey; a blocked content security policy is a console error. The allow
// list and the known accessibility findings only shrink (shrinks.mjs).
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base } from "@playwright/test";

export { expect };

// A token, a cloud key, a private key or a signed token, by its shape.
const secretShaped =
  /gh[pousr]_[A-Za-z0-9]{36}|AKIA[0-9A-Z]{16}|-{5}BEGIN [A-Z ]*PRIVATE KEY-{5}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/;

export const test = base.extend({
  // Texts a console error or warning may hold.
  allowedConsole: [[], { option: true }],
  consoleGuard: [
    async ({ context, allowedConsole }, use) => {
      const problems = [];
      const hold = (kind, text) => {
        // The value itself is never written out again.
        if (secretShaped.test(text)) {
          problems.push(`${kind}: a secret-shaped value`);
        } else if (kind !== "console" && !allowedConsole.some((allowed) => text.includes(allowed))) {
          problems.push(`${kind}: ${text}`);
        }
      };
      context.on("console", (message) =>
        hold(["error", "warning"].includes(message.type()) ? `console ${message.type()}` : "console", message.text()),
      );
      context.on("weberror", (webError) => hold("uncaught", webError.error().message));
      await use();
      expect(problems, "the console").toEqual([]);
    },
    { auto: true },
  ],
});

// expectAccessible fails on every violation and incomplete result of the page as
// it stands that is not on the known list, one "<rule> <selector>" each.
export async function expectAccessible(page, known = []) {
  const { violations, incomplete } = await new AxeBuilder({ page }).analyze();
  const found = [...violations, ...incomplete].flatMap(({ id, nodes }) =>
    nodes.map((node) => `${id} ${node.target.join(" ")}`),
  );
  expect(
    found.filter((finding) => !known.includes(finding)),
    "accessibility findings",
  ).toEqual([]);
}
