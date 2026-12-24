// The network half of web.structure.1: one module touches the network, and
// every other file takes data as arguments.
import path from "node:path";
import type { Rule, Scope } from "eslint";
import type { Expression, MemberExpression, Node, ObjectPattern, PrivateIdentifier, Super } from "estree";

const rule = "web.structure.1";

// Options name the one module allowed to reach the network.
export interface Options {
  // allow lists its files and folders, from the working folder. It defaults
  // to none, so every use is reported.
  allow?: string[];
}

const apis = new Set(["fetch", "EventSource", "XMLHttpRequest", "WebSocket"]);
const hosts = new Set(["window", "globalThis", "self"]);
const beacon = "sendBeacon";
// The state numbers the network constructors hold: reading one sends nothing.
const constants = new Set([
  "CONNECTING",
  "OPEN",
  "CLOSING",
  "CLOSED",
  "UNSENT",
  "OPENED",
  "HEADERS_RECEIVED",
  "LOADING",
  "DONE",
]);
// The parents that put a name in a type position. Other TypeScript parents,
// such as an assertion, wrap an expression that runs.
const typePositions = new Set(["TSTypeQuery", "TSTypeReference", "TSQualifiedName"]);

// oneNetworkModule reports a use of a browser network API outside the allowed
// module: bare, through window, globalThis or self, by bracket access or as a
// destructured name. Asking a name's type with typeof or instanceof, or reading
// a state number such as WebSocket.OPEN, reaches nothing. It does not follow a
// connector object's get or post, and it says nothing of code that writes a URL.
export const oneNetworkModule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a network call outside the one module that may make it (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          allow: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      use:
        "{{name}} reaches the network outside the one module that may: take the data as an argument, or call that module (" +
        rule +
        ")",
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const file = path.resolve(context.cwd, context.filename);
    const allowed = (options.allow ?? []).some((entry) => {
      const inside = path.relative(path.resolve(context.cwd, entry), file);
      return inside === "" || (!inside.startsWith("..") && !path.isAbsolute(inside));
    });
    if (allowed) {
      return {};
    }
    const report = (node: Node, name: string) => context.report({ node, messageId: "use", data: { name } });

    // reaches answers whether this use of a network name can send anything.
    const reaches = (node: Node): boolean => {
      const parent = (node as Node & { parent?: Node }).parent;
      switch (parent?.type) {
        case "UnaryExpression":
          return parent.operator !== "typeof";
        case "BinaryExpression":
          return parent.operator !== "instanceof" || parent.right !== node;
        case "MemberExpression":
          return parent.object !== node || !constants.has(keyOf(parent.property, parent.computed) ?? "");
        default:
          return true;
      }
    };

    // global answers whether an identifier names the browser's own binding,
    // and not one the file declares.
    const global = (wrapped: Expression | Super, name: string): boolean => {
      const node = unwrap(wrapped);
      if (node.type !== "Identifier" || node.name !== name) {
        return false;
      }
      let scope: Scope.Scope | null = context.sourceCode.getScope(node);
      while (scope !== null) {
        const variable = scope.set.get(name);
        if (variable !== undefined) {
          return variable.defs.length === 0;
        }
        scope = scope.upper;
      }
      return true;
    };
    const isHost = (node: Expression | Super): boolean => [...hosts].some((host) => global(node, host));
    const isNavigator = (wrapped: Expression | Super): boolean => {
      const node = unwrap(wrapped);
      return (
        global(node, "navigator") ||
        (node.type === "MemberExpression" && isHost(node.object) && keyOf(node.property, node.computed) === "navigator")
      );
    };

    const pattern = (node: ObjectPattern, from: Expression) => {
      const names = isHost(from) ? apis : isNavigator(from) ? new Set([beacon]) : undefined;
      if (names === undefined) {
        return;
      }
      for (const property of node.properties) {
        if (property.type !== "Property") {
          continue;
        }
        const name = keyOf(property.key, property.computed);
        if (name !== undefined && names.has(name)) {
          report(property, name);
        }
      }
    };

    return {
      MemberExpression(node: MemberExpression) {
        const name = keyOf(node.property, node.computed);
        if (name !== undefined && apis.has(name) && isHost(node.object)) {
          if (reaches(node)) {
            report(node, name);
          }
        } else if (name === beacon && isNavigator(node.object)) {
          report(node, name);
        }
      },
      VariableDeclarator(node) {
        if (node.id.type === "ObjectPattern" && node.init) {
          pattern(node.id, node.init);
        }
      },
      AssignmentExpression(node) {
        if (node.left.type === "ObjectPattern") {
          pattern(node.left, node.right);
        }
      },
      "Program:exit"(program) {
        const globals = context.sourceCode.getScope(program);
        const references = [
          ...globals.through,
          ...globals.variables.filter((v) => v.defs.length === 0).flatMap((v) => v.references),
        ];
        for (const reference of new Set(references)) {
          const node = reference.identifier;
          // A JSX tag name is a reference too, and calls no network API.
          if (node.type !== "Identifier") {
            continue;
          }
          // A name in a type, such as typeof fetch, calls nothing.
          const parent = (node as typeof node & { parent?: { type: string } }).parent;
          if (apis.has(node.name) && global(node, node.name) && !typePositions.has(parent?.type ?? "") && reaches(node)) {
            report(node, node.name);
          }
        }
      },
    };
  },
};

// unwrap drops the TypeScript wrappers, such as as any, that leave a value as
// it is.
function unwrap(node: Expression | Super): Expression | Super {
  const wrapper = node as unknown as { type: string; expression?: Expression };
  return wrapper.type.startsWith("TS") && wrapper.expression ? unwrap(wrapper.expression) : node;
}

// keyOf is a property's name when the source states it: a plain name, or a
// string in brackets.
function keyOf(key: Expression | PrivateIdentifier, computed: boolean): string | undefined {
  if (!computed && key.type === "Identifier") {
    return key.name;
  }
  return key.type === "Literal" && typeof key.value === "string" ? key.value : undefined;
}
