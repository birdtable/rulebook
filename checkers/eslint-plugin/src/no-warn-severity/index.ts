// The flat-config half of ts.lint.3: every rule in the one config is an error
// or off, never a warning.
import type { Rule } from "eslint";
import type { Expression, Node, ObjectExpression, Property, SpreadElement } from "estree";

const rule = "ts.lint.3";

// The linter options whose value is a severity. true is read as "warn".
const severityOptions = new Set(["reportUnusedDisableDirectives", "reportUnusedInlineConfigs"]);

// noWarnSeverity reports, in a flat config, a rule set to warn (`"warn"` or
// 1, alone or first in an array) and a linter option that reports at warn
// (`"warn"`, 1 or true). A warning is read by nobody and fails no gate: the
// rule is set to error, or off and recorded on the off-list with its reason.
export const noWarnSeverity: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a rule or linter option set to warn in a flat config (${rule})`,
    },
    schema: [],
    messages: {
      rule:
        "{{name}} is set to warn, which fails no gate: set it to error, or off with its reason on the off-list (" +
        rule +
        ")",
      option:
        "{{name}} reports at warn, which fails no gate: set it to error, or off (" + rule + ")",
    },
  },
  create(context) {
    return {
      Property(node: Property) {
        const name = keyName(node);
        const value = unwrap(node.value);
        if (name === "rules" && value.type === "ObjectExpression") {
          for (const entry of entries(value)) {
            if (isWarn(severityOf(entry.value))) {
              context.report({ node: entry.value, messageId: "rule", data: { name: keyName(entry) ?? "this rule" } });
            }
          }
        }
        if (name !== undefined && severityOptions.has(name) && isWarnOption(node.value)) {
          context.report({ node: node.value, messageId: "option", data: { name } });
        }
      },
    };
  },
};

// keyName is a property's key as written, or undefined when it is computed.
function keyName(node: Property): string | undefined {
  if (node.computed) {
    return node.key.type === "Literal" && typeof node.key.value === "string" ? node.key.value : undefined;
  }
  if (node.key.type === "Identifier") {
    return node.key.name;
  }
  return node.key.type === "Literal" ? String(node.key.value) : undefined;
}

// entries are an object's own properties, its spreads left out.
function entries(object: ObjectExpression): Property[] {
  return object.properties.filter((p: Property | SpreadElement): p is Property => p.type === "Property");
}

// unwrap drops the TypeScript wrappers, such as as const and satisfies, that
// leave a value as it is.
function unwrap(node: Node): Node {
  const wrapper = node as unknown as { type: string; expression?: Node };
  return wrapper.type.startsWith("TS") && wrapper.expression ? unwrap(wrapper.expression) : node;
}

// severityOf is the severity of a rule's entry: the value, or its array's
// first element.
function severityOf(wrapped: Node): Node | undefined {
  const value = unwrap(wrapped);
  if (value.type === "ArrayExpression") {
    const first = value.elements[0];
    return first === null || first === undefined || first.type === "SpreadElement" ? undefined : first;
  }
  return value;
}

// isWarn answers whether a severity is warn: "warn" or 1, or a template that
// holds warn and nothing else.
function isWarn(wrapped: Node | undefined): boolean {
  if (wrapped === undefined) {
    return false;
  }
  const node = unwrap(wrapped);
  if (node.type === "TemplateLiteral") {
    return node.expressions.length === 0 && node.quasis[0]?.value.cooked === "warn";
  }
  return node.type === "Literal" && (node.value === "warn" || node.value === 1);
}

function isWarnOption(wrapped: Expression | Node): boolean {
  const node = unwrap(wrapped);
  return isWarn(node) || (node.type === "Literal" && node.value === true);
}
