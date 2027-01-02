// The markup half of astro.lint.1: is:inline leaves an element's script or style
// as it is written, so it stands only in the files the project lists.
import { existsSync } from "node:fs";
import path from "node:path";
import type { Rule } from "eslint";
import type { Node } from "estree";

const rule = "astro.lint.1";

export interface Options {
  // exempt lists the files where is:inline may stand, as globs from the
  // repository's root. It defaults to none, so every use is reported.
  exempt?: string[];
}

// An attribute and the element it stands on, as astro-eslint-parser gives them.
interface Attribute {
  name: { type: string; namespace?: { name: string }; name: string | { name: string } };
  parent: { name: { name?: string } };
}

// inlineDirective reports is:inline on an element of an .astro file that no
// glob of exempt names. The root is the nearest folder above the file that
// holds .git, so a project below the root writes its globs from the root too;
// where there is none, it is the folder ESLint runs in.
export const inlineDirective: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `is:inline outside the files that may hold it (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          exempt: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      inline:
        "is:inline on {{element}} outside the files that may hold it: drop it, so that Astro processes the element (" +
        rule +
        ")",
    },
  },
  create(context) {
    const file = path.resolve(context.cwd, context.filename);
    if (!file.endsWith(".astro")) {
      return {};
    }
    const options: Options = context.options[0] ?? {};
    const globs = options.exempt ?? [];
    if (globs.length > 0) {
      const from = path.relative(rootOf(file) ?? context.cwd, file).split(path.sep).join("/");
      if (globs.some((glob) => path.posix.matchesGlob(from, glob))) {
        return {};
      }
    }
    return {
      JSXAttribute(node: Node) {
        const { name, parent } = node as unknown as Attribute;
        if (name.type === "JSXNamespacedName" && name.namespace?.name === "is" && (name.name as { name: string }).name === "inline") {
          context.report({ node, messageId: "inline", data: { element: parent.name.name ?? "an element" } });
        }
      },
    };
  },
};

function rootOf(file: string): string | undefined {
  let folder = path.dirname(file);
  while (!existsSync(path.join(folder, ".git"))) {
    const above = path.dirname(folder);
    if (above === folder) {
      return undefined;
    }
    folder = above;
  }
  return folder;
}
