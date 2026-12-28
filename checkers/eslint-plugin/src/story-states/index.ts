// The named states of web.testing.8 in one story file, *.stories.*; other files
// are not looked at. That a page has one is a check over the file list.
import type { Rule } from "eslint";
import { textOf } from "../shared/syntax.ts";

// states is the list the book's rule names, the phone story as Phone.
const states = [
  "Default",
  "Loading",
  "Empty",
  "Error",
  "NoPermission",
  "Phone",
  "Allowed",
  "Denied",
  "CheckingAccess",
  "Degraded",
];

const rule = "web.testing.8";

export const storyStates: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a story file without one of the named states (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          named: { type: "string", minLength: 1 },
          states: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      missing: "there is no {{state}} story: export one under that name (" + rule + ")",
    },
  },
  create(context) {
    const options: { states?: string[]; named?: string } = context.options[0] ?? {};
    const exported = new Set<string>();
    let open = false;
    if (!new RegExp(options.named ?? "\\.stories\\.[cm]?[jt]sx?$").test(context.filename)) {
      return {};
    }
    return {
      ExportNamedDeclaration(node) {
        // A type under a state's name is no story.
        if ((node as { exportKind?: string }).exportKind === "type") {
          return;
        }
        const made = node.declaration;
        if (made?.type === "VariableDeclaration") {
          for (const one of made.declarations) {
            if (one.id.type === "Identifier") {
              exported.add(one.id.name);
            }
          }
        } else if (made?.type === "FunctionDeclaration" || made?.type === "ClassDeclaration") {
          exported.add(made.id.name);
        }
        for (const one of node.specifiers) {
          if ((one as { exportKind?: string }).exportKind === "type") {
            continue;
          }
          const as = one.exported.type === "Identifier" ? one.exported.name : textOf(one.exported);
          if (as !== undefined) {
            exported.add(as);
          }
        }
      },
      ExportAllDeclaration(node) {
        // A type gives no value, and a named one gives its one name.
        if ((node as { exportKind?: string }).exportKind === "type") {
          return;
        }
        if (!node.exported) {
          open = true;
          return;
        }
        const as = node.exported.type === "Identifier" ? node.exported.name : textOf(node.exported);
        if (as !== undefined) {
          exported.add(as);
        }
      },
      "Program:exit"(program) {
        // A re-export of everything may hold any name.
        if (open) {
          return;
        }
        for (const state of options.states ?? states) {
          if (!exported.has(state)) {
            context.report({ node: program, messageId: "missing", data: { state } });
          }
        }
      },
    };
  },
};
