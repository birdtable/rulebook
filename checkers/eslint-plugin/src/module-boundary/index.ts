// The import half of arch.layers.5: a module is reached from outside only
// through its public entry, never by a deep import or a relative path across
// modules.
import path from "node:path";
import type { Rule } from "eslint";
import type { Node } from "estree";

const rule = "arch.layers.5";

// Options are where the modules stand and how they are named from outside.
export interface Options {
  // root is the folder that holds one folder per module, from the working
  // folder. It defaults to src/modules.
  root?: string;
  // aliases are the import prefixes that name root, such as "@/modules".
  aliases?: string[];
  // entries are the file names, without their extension, that a module
  // exposes beside its folder's own index. They default to none.
  entries?: string[];
}

// moduleBoundary reports an import, export-from or import() whose source
// reaches into another module: a relative path into a module from outside it,
// or an alias path past another module's folder to a file that is neither its
// index nor one of its entries. A module's own files import each other freely,
// by either path.
export const moduleBoundary: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a deep import into a module, or a relative path across modules (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          root: { type: "string", minLength: 1 },
          aliases: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
          entries: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      relative:
        "this relative path reaches module {{module}} from outside it: import it by its alias, through its public entry (" +
        rule +
        ")",
      deep:
        "this import reaches past the public entry of module {{module}}: import what it exports from {{entry}} (" +
        rule +
        ")",
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const root = path.resolve(context.cwd, options.root ?? "src/modules");
    const aliases = options.aliases ?? [];
    const entries = new Set(options.entries ?? []);
    const file = path.resolve(context.cwd, context.filename);
    const own = moduleOf(root, file);

    function check(source: Node | null | undefined): void {
      if (source?.type !== "Literal" || typeof source.value !== "string") {
        return;
      }
      const spec = source.value;
      if (spec.startsWith("./") || spec.startsWith("../")) {
        const target = moduleOf(root, path.resolve(path.dirname(file), spec));
        if (target !== undefined && target.name !== own?.name) {
          context.report({ node: source, messageId: "relative", data: { module: target.name } });
        }
        return;
      }
      for (const alias of aliases) {
        if (!spec.startsWith(alias + "/")) {
          continue;
        }
        // Resolved first, so that a .. does not hide the module it lands in.
        const at = path.resolve(root, spec.slice(alias.length + 1));
        const name = moduleOf(root, at)?.name;
        if (name === undefined || name === own?.name) {
          return;
        }
        const inner = path.relative(path.join(root, name), at).split(path.sep).filter(Boolean);
        if (inner.length === 0) {
          return;
        }
        const last = stem(inner[0] ?? "");
        if (inner.length === 1 && (last === "index" || entries.has(last))) {
          return;
        }
        context.report({ node: source, messageId: "deep", data: { module: name, entry: `${alias}/${name}` } });
        return;
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
    };
  },
};

// moduleOf names the module a path stands in, or is undefined when the path is
// not inside root's folders.
function moduleOf(root: string, at: string): { name: string } | undefined {
  const rel = path.relative(root, at);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    return undefined;
  }
  const name = rel.split(path.sep)[0];
  return name === undefined || name === "" ? undefined : { name };
}

// stem is a file name without its extension.
function stem(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}
