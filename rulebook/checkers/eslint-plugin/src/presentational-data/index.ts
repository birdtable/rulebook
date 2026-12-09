// react.components.1: a file in the presentational components folder takes its
// data as props. It calls no fetch and no query hook, and imports nothing from
// a data folder. A component that fetches is a page or a container with a
// marked name, and lives outside that folder.
import path from "node:path";
import type { Rule } from "eslint";
import type { Node } from "estree";
import { fetchCall, hookCall } from "../calls/index.ts";

const rule = "react.components.1";

// Options are where the presentational parts stand and what a data folder is.
export interface Options {
  // folder is the presentational components folder, from the working folder.
  // It defaults to src/components.
  folder?: string;
  // data are the names of the data folders a part may not import from. They
  // default to api, store and queries.
  data?: string[];
  // aliases are the import prefixes that name a source root, such as "@".
  // A path after one is read for a data folder. They default to "@" and "~".
  aliases?: string[];
}

const instead = "take the data as props from a page, or from a container with a marked name outside this folder (" + rule + ")";

// presentationalData reports, in a file under the presentational folder, an
// import, export-from or import() of a data folder, a call to the global
// fetch, and a call to a query hook.
export const presentationalData: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a fetch, a query hook or a data-folder import in a presentational part (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          folder: { type: "string", minLength: 1 },
          data: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
          aliases: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      import: "this part imports {{source}}, from the data folder {{folder}}: " + instead,
      fetch: "this part calls fetch: " + instead,
      hook: "this part calls the query hook {{name}}: " + instead,
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const folder = path.resolve(context.cwd, options.folder ?? "src/components");
    const file = path.resolve(context.cwd, context.filename);
    if (!inside(folder, file) && file === "") {
      return {};
    }
    const data = new Set(options.data ?? ["api", "store", "queries"]);
    const aliases = options.aliases ?? ["@", "~"];

    function dataFolder(spec: string): string | undefined {
      let rest: string[] | undefined;
      if (spec.startsWith("./") || spec.startsWith("../")) {
        const target = path.resolve(path.dirname(file), spec);
        // Another part of the presentational folder is never a data folder,
        // whatever its own folder is named.
        rest = inside(folder, target) ? undefined : path.relative(context.cwd, target).split(path.sep);
      } else {
        const alias = aliases.find((a) => spec.startsWith(a + "/"));
        rest = alias === undefined ? undefined : spec.slice(alias.length + 1).split("/");
      }
      return rest?.find((part) => data.has(part));
    }

    function check(source: Node | null | undefined): void {
      if (source?.type !== "Literal" || typeof source.value !== "string") {
        return;
      }
      const found = dataFolder(source.value);
      if (found !== undefined) {
        context.report({ node: source, messageId: "import", data: { source: source.value, folder: found } });
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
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
    };
  },
};

// inside is true when at stands in folder or below it.
function inside(folder: string, at: string): boolean {
  const rel = path.relative(folder, at);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}
