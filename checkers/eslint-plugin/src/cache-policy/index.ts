// react.server-state.2: freshness settings come from one policy file, and a
// query key's first segment from a key file.
import path from "node:path";
import type { Rule } from "eslint";
import type { Expression, Node, Pattern, Property } from "estree";

const rule = "react.server-state.2";

// Options name the files that may state the values, from the working folder.
export interface Options {
  // policy lists the files that may write a stale or gc time. It defaults to
  // none.
  policy?: string[];
  // keys lists the files that may write a query key's first segment. It
  // defaults to none.
  keys?: string[];
}

const times = new Set(["staleTime", "gcTime"]);

// cachePolicy reports a stale or gc time written as a number outside the
// policy file, and a query key that starts with a string outside a key file.
// Two key files claiming one namespace is a fact of two files, which a lint
// rule reading one file cannot see.
export const cachePolicy: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a freshness time or a key namespace written outside its file (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          policy: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
          keys: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      time: "{{name}} is written here: take it from the cache policy file (" + rule + ")",
      key: "this query key names its own first segment: take it from a key file (" + rule + ")",
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const file = path.resolve(context.cwd, context.filename);
    const listed = (files: string[] = []) => files.some((f) => path.resolve(context.cwd, f) === file);
    const policy = listed(options.policy);
    const keys = listed(options.keys);
    return {
      Property(node: Property) {
        const name =
          !node.computed && node.key.type === "Identifier"
            ? node.key.name
            : node.key.type === "Literal"
              ? String(node.key.value)
              : undefined;
        if (name === undefined) {
          return;
        }
        if (!policy && times.has(name) && isNumber(node.value)) {
          context.report({ node: node.value as Node, messageId: "time", data: { name } });
        }
        const value = unwrap(node.value);
        if (!keys && name === "queryKey" && value.type === "ArrayExpression") {
          const first = value.elements[0];
          if (first && first.type !== "SpreadElement") {
            const head = unwrap(first);
            if (head.type === "TemplateLiteral" || (head.type === "Literal" && typeof head.value === "string")) {
              context.report({ node: head, messageId: "key" });
            }
          }
        }
      },
    };
  },
};

// unwrap drops the TypeScript wrappers, such as as const, that leave a value
// as it is.
function unwrap(node: Expression | Pattern): Expression | Pattern {
  const wrapper = node as unknown as { type: string; expression?: Expression };
  return wrapper.type.startsWith("TS") && wrapper.expression ? unwrap(wrapper.expression) : node;
}

// isNumber answers whether the value is a number written in place: a literal,
// Infinity, or arithmetic over them.
function isNumber(node: Expression | Pattern): boolean {
  const value = unwrap(node);
  switch (value.type) {
    case "Literal":
      return typeof value.value === "number";
    case "Identifier":
      return value.name === "Infinity";
    case "UnaryExpression":
      return isNumber(value.argument);
    case "BinaryExpression":
      return value.left.type !== "PrivateIdentifier" && isNumber(value.left) && isNumber(value.right);
    default:
      return false;
  }
}
