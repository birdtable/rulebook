// The data calls two rules look for: a call to the global fetch, and a call to
// a query hook. Neither rule follows a call into another file.
import type { Rule, Scope } from "eslint";
import type { CallExpression } from "estree";

// queryHook is the name shape of a query library's hooks: useQuery,
// useSuspenseQuery, useInfiniteQuery, useQueries, useMutation and the like.
const queryHook = /^use[A-Za-z0-9]*(Query|Queries|Mutation)$/;

// fetchCall is true when node calls the global fetch, as `fetch(...)` or as a
// member of `window`, `globalThis` or `self`, and the name is not a binding of
// the file's own.
export function fetchCall(context: Rule.RuleContext, node: CallExpression): boolean {
  const callee = node.callee;
  if (callee.type === "Identifier") {
    return callee.name === "fetch" && global(context, node, "fetch");
  }
  if (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier" &&
    callee.property.name === "fetch" &&
    callee.object.type === "Identifier" &&
    ["window", "globalThis", "self"].includes(callee.object.name)
  ) {
    return global(context, node, callee.object.name);
  }
  return false;
}

// hookCall is the name of the query hook node calls, or undefined when it
// calls none.
export function hookCall(node: CallExpression): string | undefined {
  const callee = node.callee;
  return callee.type === "Identifier" && queryHook.test(callee.name) ? callee.name : undefined;
}

// global is true when name, read at node, is bound nowhere in the file.
function global(context: Rule.RuleContext, node: CallExpression, name: string): boolean {
  let scope: Scope.Scope | null = context.sourceCode.getScope(node);
  while (scope !== null) {
    const found = scope.set.get(name);
    if (found !== undefined && found.defs.length > 0) {
      return false;
    }
    scope = scope.upper;
  }
  return true;
}
