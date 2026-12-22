// web.content.11: a server's own sentence is shown only through the marker
// part, so that each use is declared and can be counted.
import type { Rule } from "eslint";

const rule = "web.content.11";

export interface Options {
  // marker names the element that may show server text. It defaults to
  // ServerText.
  marker?: string;
  // raw lists the two-part names that hold server text. It defaults to
  // error.detail and res.message.
  raw?: string[];
}

// Part is the little of a syntax node this rule reads. The estree types carry
// neither JSX nor the TypeScript wrappers.
interface Part {
  type: string;
  name?: string | Part;
  parent?: Part;
  openingElement?: Part;
  expression?: Part;
  expressions?: Part[];
  object?: Part;
  property?: Part;
  computed?: boolean;
  value?: unknown;
  key?: Part;
  properties?: Part[];
  operator?: string;
  left?: Part;
  right?: Part;
  consequent?: Part;
  alternate?: Part;
}

// serverText reports a server text field rendered by JSX outside the marker.
// It follows the value through the operators that hand it on. A field passed
// through a call or held under another name first is not seen.
export const serverText: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: { description: `a server's own text rendered without its marker (${rule})` },
    schema: [
      {
        type: "object",
        properties: {
          marker: { type: "string", minLength: 1 },
          raw: { type: "array", items: { type: "string", pattern: "^[^.]+\\.[^.]+$" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      raw: "{{name}} is the server's own text: show it through the marker part (" + rule + ")",
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const marker = options.marker ?? "ServerText";
    const raw = new Set(options.raw ?? ["error.detail", "res.message"]);
    return {
      JSXExpressionContainer(node: unknown) {
        const container = node as Part;
        if (marked(container, marker)) {
          return;
        }
        for (const [part, name] of shown(container.expression, raw)) {
          context.report({ node: part as unknown as Rule.Node, messageId: "raw", data: { name } });
        }
      },
    };
  },
};

// marked answers whether the node is a child or an attribute of the marker, at
// any depth.
function marked(node: Part, marker: string): boolean {
  for (let at: Part | undefined = node.parent; at; at = at.parent) {
    const opening = at.type === "JSXElement" ? at.openingElement : at.type === "JSXOpeningElement" ? at : undefined;
    if (opening && (opening.name as Part | undefined)?.name === marker) {
      return true;
    }
  }
  return false;
}

// shown lists the raw fields that the expression's value can be.
function shown(node: Part | undefined, raw: Set<string>): [Part, string][] {
  if (!node) {
    return [];
  }
  switch (node.type) {
    case "MemberExpression": {
      const target = unwrap(node.object);
      const object = target?.type === "MemberExpression" ? target.property : target;
      const field = node.computed ? node.property?.value : node.property?.name;
      const name = `${String(object?.name)}.${String(field)}`;
      return raw.has(name) ? [[node, name]] : [];
    }
    case "ObjectExpression":
      // The one object that renders text is dangerouslySetInnerHTML's.
      return (node.properties ?? []).flatMap((p) => (p.key?.name === "__html" ? shown(p.value as Part, raw) : []));
    case "LogicalExpression":
      // The left of && is a test; its value shows only when it is empty.
      return [...(node.operator === "&&" ? [] : shown(node.left, raw)), ...shown(node.right, raw)];
    case "BinaryExpression":
      return node.operator === "+" ? [...shown(node.left, raw), ...shown(node.right, raw)] : [];
    case "ConditionalExpression":
      return [...shown(node.consequent, raw), ...shown(node.alternate, raw)];
    case "TemplateLiteral":
      return (node.expressions ?? []).flatMap((e) => shown(e, raw));
    case "ChainExpression":
      return shown(node.expression, raw);
    default:
      return node.type.startsWith("TS") ? shown(node.expression, raw) : [];
  }
}

// unwrap drops the wrappers around a value: the TypeScript ones, such as a
// non-null mark, and an optional chain.
function unwrap(node: Part | undefined): Part | undefined {
  return node?.type.startsWith("TS") || node?.type === "ChainExpression" ? unwrap(node.expression) : node;
}
