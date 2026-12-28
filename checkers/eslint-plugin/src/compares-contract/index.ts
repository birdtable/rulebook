// The page's half of daemon.lifecycle.3: the config points the rule at the one
// client file, which compares the contract number.
import path from "node:path";
import type { Rule } from "eslint";
import type { Node } from "estree";
import { unwrap } from "../shared/syntax.ts";

const rule = "daemon.lifecycle.3";

export const comparesContract: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a page client that never compares the contract number (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          client: { type: "string", minLength: 1 },
          field: { type: "string", minLength: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      never: "nothing here compares {{field}}: compare the server's number with the page's, and reload or stop (" + rule + ")",
    },
  },
  create(context) {
    const options: { field?: string; client?: string } = context.options[0] ?? {};
    const file = path.resolve(context.cwd, context.filename);
    if (options.client === undefined || file !== path.resolve(context.cwd, options.client)) {
      return {};
    }
    const field = options.field ?? "contract";
    const equality = new Set(["==", "!=", "===", "!=="]);
    // The last name alone: whatever it is read off, through ?. as well.
    const named = (wrapped: Node): boolean => {
      const node = unwrap(wrapped);
      if (node.type === "ChainExpression") {
        return named(node.expression);
      }
      const last = node.type === "MemberExpression" && !node.computed ? node.property : node;
      return last.type === "Identifier" && last.name === field;
    };
    let compared = false;
    return {
      // The shared pairing helper takes the number, and a switch compares it.
      CallExpression(node) {
        if (node.arguments.some((one) => named(one as Node))) {
          compared = true;
        }
      },
      SwitchStatement(node) {
        if (named(node.discriminant)) {
          compared = true;
        }
      },
      BinaryExpression(node) {
        if (equality.has(node.operator) && (named(node.left as Node) || named(node.right))) {
          compared = true;
        }
      },
      "Program:exit"(program) {
        if (!compared) {
          context.report({ node: program, messageId: "never", data: { field } });
        }
      },
    };
  },
};
