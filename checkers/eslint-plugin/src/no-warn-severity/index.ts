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
        if (name === "rules" && node.value.type === "ObjectExpression") {
          for (const entry of entries(node.value)) {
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

// severityOf is the severity of a rule's entry: the value, or its array's
// first element.
function severityOf(value: Node): Node | undefined {
  if (value.type === "ArrayExpression") {
    const first = value.elements[0];
    return first === null || first === undefined || first.type === "SpreadElement" ? undefined : first;
  }
  return value;
}

function isWarn(node: Node | undefined): boolean {
  return node?.type === "Literal" && (node.value === "warn" || node.value === 1);
}

function isWarnOption(node: Expression | Node): boolean {
  return isWarn(node) || (node.type === "Literal" && node.value === true);
}
