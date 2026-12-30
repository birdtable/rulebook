// web.permissions.9 in one manifest: an object with `routes`, keyed by path,
// and `nav`, whose items name a path in `to`. A path the object does not hold
// is not compared.
import type { Rule } from "eslint";
import type { Node, ObjectExpression } from "estree";
import { propertyOf, textOf, unwrap } from "../shared/syntax.ts";

const rule = "web.permissions.9";

export const routePermissions: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a navigation item that asks for another permission than its page (${rule})`,
    },
    schema: [],
    messages: {
      differs: "this item and the page {{to}} ask for different permissions: give both the same (" + rule + ")",
    },
  },
  create(context) {
    const written = (node: Node | undefined) =>
      node === undefined ? "" : (textOf(node) ?? context.sourceCode.getText(unwrap(node)));
    const items = (wrapped: Node | undefined, routes: ObjectExpression) => {
      const list = unwrap(wrapped);
      if (list?.type !== "ArrayExpression") {
        return;
      }
      for (const element of list.elements) {
        const item = unwrap(element);
        if (item?.type !== "ObjectExpression") {
          continue;
        }
        items(propertyOf(item, "children")?.value as Node | undefined, routes);
        const to = textOf(propertyOf(item, "to")?.value as Node | undefined);
        const page = unwrap(to === undefined ? undefined : propertyOf(routes, to)?.value);
        if (to === undefined || page?.type !== "ObjectExpression") {
          continue;
        }
        const asked = written(propertyOf(item, "permission")?.value as Node | undefined);
        const needed = written(propertyOf(page, "permission")?.value as Node | undefined);
        if (asked !== needed) {
          context.report({ node: item, messageId: "differs", data: { to } });
        }
      }
    };
    return {
      ObjectExpression(node) {
        const routes = unwrap(propertyOf(node, "routes")?.value);
        if (routes?.type === "ObjectExpression") {
          items(propertyOf(node, "nav")?.value as Node | undefined, routes);
        }
      },
    };
  },
};
