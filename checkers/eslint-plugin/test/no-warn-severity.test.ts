import { noWarnSeverity } from "../src/no-warn-severity/index.ts";
import { tester } from "./tester.ts";

tester.run("no-warn-severity", noWarnSeverity, {
  valid: [
    // A computed key names no rules object, and an empty entry no severity.
    `export default [{ [rules]: { "no-console": "warn" } }];`,
    `export default [{ rules: { eqeqeq: [] } }];`,
    // Every rule at error or off, and the linter options at error.
    `export const config = [{
      rules: { "no-console": "error", eqeqeq: ["error", "always"], "no-alert": "off", "no-debugger": 2, "no-var": 0, "no-eval": ["off"] },
      linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "off" },
    }];`,
    // A rules object outside a config reads the same: only warn is refused.
    `const rules = { warn: "error" };`,
    // A severity read from elsewhere is not judged here.
    `const level = pick(); export const config = [{ rules: { "no-console": level } }];`,
  ],
  invalid: [
    {
      code: `export default [{ rules: { "no-console": "warn" } satisfies Rules }];`,
      errors: [{ messageId: "rule", data: { name: "no-console" } }],
    },
    {
      code: `export default [{ rules: { "no-console": "warn" } as const }];`,
      errors: [{ messageId: "rule", data: { name: "no-console" } }],
    },
    {
      code: `export default [{ rules: { eqeqeq: "warn" as const, "no-var": ["warn"] as const } }];`,
      errors: [
        { messageId: "rule", data: { name: "eqeqeq" } },
        { messageId: "rule", data: { name: "no-var" } },
      ],
    },
    {
      code: 'export default [{ rules: { "no-eval": `warn` }, linterOptions: { reportUnusedInlineConfigs: `warn` } }];',
      errors: [
        { messageId: "rule", data: { name: "no-eval" } },
        { messageId: "option", data: { name: "reportUnusedInlineConfigs" } },
      ],
    },
    {
      code: `export const config = [{ rules: { "no-console": "warn" } }];`,
      errors: [{ messageId: "rule", data: { name: "no-console" } }],
    },
    {
      code: `export const config = [{ rules: { eqeqeq: [1, "always"] } }];`,
      errors: [{ messageId: "rule", data: { name: "eqeqeq" } }],
    },
    {
      code: `export const config = [{ rules: { "no-alert": "error", ["no-var"]: ["warn"] } }];`,
      errors: [{ messageId: "rule", data: { name: "no-var" } }],
    },
    {
      code: `export const config = [{ linterOptions: { reportUnusedDisableDirectives: true, reportUnusedInlineConfigs: "warn" } }];`,
      errors: [
        { messageId: "option", data: { name: "reportUnusedDisableDirectives" } },
        { messageId: "option", data: { name: "reportUnusedInlineConfigs" } },
      ],
    },
    {
      code: `export const config = [{ linterOptions: { reportUnusedDisableDirectives: 1 } }];`,
      errors: [{ messageId: "option", data: { name: "reportUnusedDisableDirectives" } }],
    },
  ],
});
