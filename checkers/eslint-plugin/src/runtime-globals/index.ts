// ts.lint-config.6: the config that lints a plain script declares the runtime's
// globals, or names them in a `/* global */` comment of its own. A plain script
// is known by its name; only the project knows which folders hold the browser's.
// Where it names none, a script may run in either, and either's global will do.
import path from "node:path";
import type { Rule } from "eslint";

const rule = "ts.lint-config.6";

export const runtimeGlobals: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a plain script linted without the runtime's globals (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          browser: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
          named: { type: "string", minLength: 1 },
          globals: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      absent: "{{name}} is not declared for this file: add the runtime's globals to languageOptions (" + rule + ")",
    },
  },
  create(context) {
    const options: { globals?: string[]; browser?: string[]; named?: string } = context.options[0] ?? {};
    if (!new RegExp(options.named ?? "\\.[cm]?js$").test(context.filename)) {
      return {};
    }
    const file = path.resolve(context.cwd, context.filename);
    const inBrowser = (options.browser ?? []).some((folder) => {
      const inside = path.relative(path.resolve(context.cwd, folder), file);
      return !inside.startsWith("..") && !path.isAbsolute(inside);
    });
    return {
      Program(program) {
        // ESLint puts the config's globals and a `/* global */` comment's into
        // the global scope. A script's own top-level name is there too, and is
        // not asked for.
        let scope = context.sourceCode.getScope(program);
        while (scope.upper) {
          scope = scope.upper;
        }
        if (!options.browser?.length && scope.set.has("window")) {
          return;
        }
        for (const name of inBrowser ? ["window"] : (options.globals ?? ["process"])) {
          if (!scope.set.has(name)) {
            context.report({ node: program, messageId: "absent", data: { name } });
          }
        }
      },
    };
  },
};
