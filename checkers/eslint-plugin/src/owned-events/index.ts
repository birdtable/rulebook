// service.events.3 at the publish call: the config hands the rule the families
// the event catalogue gives to this service.
import type { Rule } from "eslint";
import type { Node } from "estree";
import { nameOf, textOf } from "../shared/syntax.ts";

const rule = "service.events.3";

export const ownedEvents: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a publish of an event family the service does not own (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          calls: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, uniqueItems: true },
          families: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unknown: "{{name}} is in no family this service owns: publish your own, or ask its owner (" + rule + ")",
    },
  },
  create(context) {
    const options: { calls?: string[]; families?: string[] } = context.options[0] ?? {};
    const calls = new Set(options.calls ?? ["bus.publish"]);
    const known = options.families ?? [];
    return {
      CallExpression(node) {
        const callee = nameOf(node.callee as Node);
        if (callee === undefined || !calls.has(callee)) {
          return;
        }
        const value = node.arguments[0];
        const name = textOf(value as Node | undefined);
        // A name built at run time is another rule's matter.
        if (value !== undefined && name !== undefined && !known.some((one) => name === one || name.startsWith(`${one}.`))) {
          context.report({ node: value, messageId: "unknown", data: { name } });
        }
      },
    };
  },
};
