// service.outbox.6 at the write call: the config hands the rule the names that
// have a registered schema.
import type { Rule } from "eslint";
import type { Node } from "estree";
import { nameOf, textOf } from "../shared/syntax.ts";

const rule = "service.outbox.6";

export const registeredEvents: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `an outbox write of an event with no schema (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          calls: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, uniqueItems: true },
          events: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
          argument: { type: "integer", minimum: 0 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unread: "nothing stands where the event name is read (argument {{argument}}): set the option argument to its place (" + rule + ")",
      unknown: "{{name}} is written with no schema: register one, or write a registered event (" + rule + ")",
    },
  },
  create(context) {
    const options: { calls?: string[]; events?: string[]; argument?: number } = context.options[0] ?? {};
    const calls = new Set(options.calls ?? ["outbox.write"]);
    const known = options.events ?? [];
    return {
      CallExpression(node) {
        const callee = nameOf(node.callee as Node);
        if (callee === undefined || !calls.has(callee)) {
          return;
        }
        const argument = options.argument ?? 1;
        const value = node.arguments[argument];
        // A spread before that place may fill it.
        if (value === undefined && !node.arguments.some((one) => one.type === "SpreadElement")) {
          context.report({ node, messageId: "unread", data: { argument: String(argument) } });
          return;
        }
        const name = textOf(value as Node | undefined);
        // A name built at run time is another rule's matter.
        if (value !== undefined && name !== undefined && !known.some((one) => one === name)) {
          context.report({ node: value, messageId: "unknown", data: { name } });
        }
      },
    };
  },
};
