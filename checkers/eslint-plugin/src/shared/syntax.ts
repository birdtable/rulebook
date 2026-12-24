// What several rules read off the syntax.
import type { Node, ObjectExpression, Property } from "estree";

// textOf is a string the source states: a string literal, or a template with
// no substitution.
export function textOf(node: Node | undefined): string | undefined {
  if (node?.type === "Literal") {
    return typeof node.value === "string" ? node.value : undefined;
  }
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

// nameOf is a callee or member written as plain names, such as bus.publish.
export function nameOf(node: Node): string | undefined {
  if (node.type === "Identifier") {
    return node.name;
  }
  if (node.type === "ThisExpression") {
    return "this";
  }
  if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") {
    const object = nameOf(node.object as Node);
    return object === undefined ? undefined : `${object}.${node.property.name}`;
  }
  return undefined;
}

// propertyOf is an object's own property of that name.
export function propertyOf(object: ObjectExpression, name: string): Property | undefined {
  return object.properties.find(
    (p): p is Property =>
      p.type === "Property" && !p.computed && (nameOf(p.key as Node) === name || textOf(p.key as Node) === name),
  );
}
