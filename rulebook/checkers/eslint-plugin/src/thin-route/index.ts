// react.routing.11: a route file only wires. It holds its route's
// configuration and one page import from a module's entry, the module of its
// own route group, and no client call, no query hook, no markup and no
// function declaration over the line limit.
import path from "node:path";
import type { Rule } from "eslint";
import type { ImportDeclaration } from "estree";
import { fetchCall, hookCall } from "../calls/index.ts";

const rule = "react.routing.11";

// Options are where the route files stand, how a module is named from them,
// and the line limit.
export interface Options {
  // routes is the folder of route files, from the working folder. It defaults
  // to src/routes. A generated file (a name ending in .gen.ts) is skipped.
  routes?: string;
  // aliases are the import prefixes that name the modules' folder, such as
  // "@/modules". They default to "@/modules".
  aliases?: string[];
  // maxLines is the most lines a function declaration in a route file may
  // span. It defaults to 10.
  maxLines?: number;
}

const instead = "a route file only wires: move it into the page or the module (" + rule + ")";

// thinRoute reports, in a route file: a second page import, a page imported
// from another module than the one the file's route group names, a call to
// the global fetch or to a query hook, markup, and a function declaration over
// the line limit. A route group is a folder named in parentheses, such as
// (ledger), and names its module.
export const thinRoute: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a route file that does more than wire one page (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          routes: { type: "string", minLength: 1 },
          aliases: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
          maxLines: { type: "integer", minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      pages: "this route file imports a second page, {{name}}: a route file imports one page (" + rule + ")",
      group:
        "this route file is in the route group ({{group}}) and imports from module {{module}}: import the page of {{group}} (" +
        rule +
        ")",
      fetch: "this route file calls fetch: " + instead,
      hook: "this route file calls the query hook {{name}}: " + instead,
      markup: "this route file holds markup: " + instead,
      long: "the function {{name}} spans {{lines}} lines, over the route file limit of {{max}}: " + instead,
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const routes = path.resolve(context.cwd, options.routes ?? "src/routes");
    const file = path.resolve(context.cwd, context.filename);
    const rel = path.relative(routes, file);
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel) || /\.gen\.[cm]?[jt]sx?$/.test(file)) {
      return {};
    }
    const aliases = options.aliases ?? ["@/modules"];
    const maxLines = options.maxLines ?? 10;
    const group = rel
      .split(path.sep)
      .slice(0, -1)
      .map((part) => /^\((.+)\)$/.exec(part)?.[1])
      .filter((name) => name !== undefined)
      .at(-1);
    let pages = 0;

    function page(node: ImportDeclaration): void {
      const spec = node.source.value;
      if (typeof spec !== "string" || typeOnly(node)) {
        return;
      }
      const alias = aliases.find((a) => spec.startsWith(a + "/"));
      if (alias === undefined) {
        return;
      }
      const module = spec.slice(alias.length + 1).split("/")[0] ?? "";
      if (group !== undefined && module !== group) {
        context.report({ node: node.source, messageId: "group", data: { group, module } });
      }
      for (const specifier of node.specifiers) {
        if (typeOnly(specifier)) {
          continue;
        }
        pages += 1;
        if (pages > 1) {
          context.report({ node: specifier, messageId: "pages", data: { name: specifier.local.name } });
        }
      }
    }

    return {
      ImportDeclaration: page,
      CallExpression: (node) => {
        if (fetchCall(context, node)) {
          context.report({ node, messageId: "fetch" });
          return;
        }
        const name = hookCall(node);
        if (name !== undefined) {
          context.report({ node, messageId: "hook", data: { name } });
        }
      },
      "JSXElement, JSXFragment": (node: Rule.Node) => {
        const parent = (node as { parent?: { type: string } }).parent;
        if (parent === undefined || !parent.type.startsWith("JSX")) {
          context.report({ node, messageId: "markup" });
        }
      },
      FunctionDeclaration: (node) => {
        const loc = node.loc;
        if (loc === null || loc === undefined) {
          return;
        }
        const lines = loc.end.line - loc.start.line + 1;
        if (lines > maxLines) {
          context.report({
            node: node.id ?? node,
            messageId: "long",
            data: { name: node.id?.name ?? "default", lines: String(lines), max: String(maxLines) },
          });
        }
      },
    };
  },
};

// typeOnly is true for an import or a specifier TypeScript marks type-only,
// which brings no page in. The TypeScript parser sets importKind, and the
// ESTree types do not name it.
function typeOnly(node: object): boolean {
  return (node as { importKind?: unknown }).importKind === "type";
}
