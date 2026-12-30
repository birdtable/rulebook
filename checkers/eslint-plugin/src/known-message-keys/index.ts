// The "a key used in code exists" half of web.content.10. The config imports
// the base language's file and hands its keys to the rule.
import type { Rule } from "eslint";
import type { Node } from "estree";
import { nameOf, textOf } from "../shared/syntax.ts";

const rule = "web.content.10";

export const knownMessageKeys: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a message key that no message file holds (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          calls: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, uniqueItems: true },
          keys: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unknown: "there is no message {{name}}: add it to the base language, or name one that is there (" + rule + ")",
    },
  },
  create(context) {
    const options: { calls?: string[]; keys?: string[] } = context.options[0] ?? {};
    const calls = new Set(options.calls ?? ["t", "msg"]);
    const known = options.keys ?? [];
    return {
      CallExpression(node) {
        const callee = nameOf(node.callee as Node);
        if (callee === undefined || !calls.has(callee)) {
          return;
        }
        const value = node.arguments[0];
        const name = textOf(value as Node | undefined);
        // A name built at run time is another rule's matter.
        if (value !== undefined && name !== undefined && !known.some((one) => one === name)) {
          context.report({ node: value, messageId: "unknown", data: { name } });
        }
      },
    };
  },
};
