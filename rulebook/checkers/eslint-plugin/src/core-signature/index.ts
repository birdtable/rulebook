// ts.type-safety.5: no `any`, no `unknown` and no untyped record in the
// exported signature of a core file. Data is parsed at the adapter's edge into
// a named type. The rule reads types through the program typescript-eslint's
// parser hands it, so an alias over a record is seen as the record it names.
import path from "node:path";
import type { Rule } from "eslint";
import type { Node } from "estree";
import type * as ts from "typescript";

const rule = "ts.type-safety.5";

// The two TypeScript type flags the rule reads, by value, so that importing
// the rule loads no compiler. test/core-signature.test.ts holds each to the
// installed compiler's own value.
export const typeFlagAny = 1;
export const typeFlagUnknown = 2;

// Options say which files are core.
export interface Options {
  // folder is the name of the core folder: a file is core when a folder on its
  // path from the working folder has this name. It defaults to core.
  folder?: string;
}

// Services is the part of typescript-eslint's parser services the rule reads.
interface Services {
  program?: ts.Program | null;
  esTreeNodeToTSNodeMap?: { get(node: unknown): ts.Node | undefined };
}

// coreSignature reports a parameter, a return, a property or an exported type
// of an export written in a core file whose type is `any`, `unknown`, or a
// record whose values are either. A union, an array or a promise is looked
// through. It reads exports written in place, not `export { name }` lists or
// re-exports.
export const coreSignature: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `any, unknown or an untyped record in an exported signature of a core file (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          folder: { type: "string", minLength: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      bad: "{{what}} is {{kind}} in an exported signature of a core file: parse the data at the adapter's edge into a named type (" + rule + ")",
      types: "this rule reads types: lint core files with typescript-eslint's parser and a project (" + rule + ")",
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const folder = options.folder ?? "core";
    const rel = path.relative(context.cwd, path.resolve(context.cwd, context.filename));
    if (!rel.split(path.sep).slice(0, -1).includes(folder)) {
      return {};
    }
    const services = context.sourceCode.parserServices as Services | undefined;
    const program = services?.program;
    const map = services?.esTreeNodeToTSNodeMap;
    if (program === undefined || program === null || map === undefined) {
      return {
        Program: (node) => context.report({ node, messageId: "types" }),
      };
    }
    const checker = program.getTypeChecker();

    function report(node: Node, what: string, type: ts.Type, unwrap: boolean): void {
      const kind = bad(checker, type, unwrap, new Set());
      if (kind !== undefined) {
        context.report({ node, messageId: "bad", data: { what, kind } });
      }
    }

    // fn reads a function: each parameter, and the return when returns is
    // set. owner is the node the parser maps to the function's declaration,
    // and where a return with no annotation is reported.
    function fn(node: FunctionLike, owner: object, name: string, returns: boolean): void {
      for (const param of node.params) {
        const at = map?.get(param);
        if (at !== undefined) {
          report(param as Node, `the parameter ${paramName(param)} of ${name}`, checker.getTypeAtLocation(at), false);
        }
      }
      if (!returns) {
        return;
      }
      const decl = map?.get(owner) as ts.SignatureDeclaration | undefined;
      const signature = decl === undefined ? undefined : checker.getSignatureFromDeclaration(decl);
      if (signature !== undefined) {
        report((node.returnType ?? owner) as Node, `the return of ${name}`, checker.getReturnTypeOfSignature(signature), true);
      }
    }

    function declaration(node: Declared): void {
      switch (node.type) {
        case "FunctionDeclaration":
        case "TSDeclareFunction":
          fn(node, node, node.id?.name ?? "the default export", true);
          return;
        case "VariableDeclaration":
          for (const each of node.declarations) {
            const name = (each.id.type === "Identifier" ? each.id.name : undefined) ?? "a binding";
            const init = each.init;
            if (init !== null && init !== undefined && (init.type === "ArrowFunctionExpression" || init.type === "FunctionExpression")) {
              fn(init, init, name, true);
              continue;
            }
            const at = map?.get(each.id);
            if (at !== undefined) {
              report(each.id as Node, `the value ${name}`, checker.getTypeAtLocation(at), false);
            }
          }
          return;
        case "ClassDeclaration":
          for (const member of node.body.body) {
            if (member.accessibility === "private" || member.accessibility === "protected" || member.key?.type === "PrivateIdentifier") {
              continue;
            }
            const memberName = member.key?.type === "Identifier" ? member.key.name : "a member";
            const owner = node.id?.name ?? "the default export";
            if (member.type === "MethodDefinition" && member.value !== undefined) {
              const constructor = member.kind === "constructor";
              fn(member.value as FunctionLike, member, constructor ? `the constructor of ${owner}` : `${owner}.${memberName}`, !constructor);
            } else if (member.type === "PropertyDefinition") {
              const at = map?.get(member);
              if (at !== undefined) {
                report(member as Node, `the property ${owner}.${memberName}`, checker.getTypeAtLocation(at), false);
              }
            }
          }
          return;
        case "TSInterfaceDeclaration":
        case "TSTypeAliasDeclaration": {
          const at = map?.get(node.id);
          if (at === undefined) {
            return;
          }
          const type = checker.getTypeAtLocation(at);
          const name = node.id.name;
          if (bad(checker, type, false, new Set()) !== undefined) {
            report(node.id as Node, `the type ${name}`, type, false);
            return;
          }
          if (type.isUnion()) {
            return;
          }
          for (const property of checker.getPropertiesOfType(type)) {
            report(node.id as Node, `the property ${name}.${property.getName()}`, checker.getTypeOfSymbolAtLocation(property, at), false);
          }
          return;
        }
        default:
          return;
      }
    }

    return {
      ExportNamedDeclaration: (node) => {
        if (node.declaration !== null && node.declaration !== undefined) {
          declaration(node.declaration as unknown as Declared);
        }
      },
      ExportDefaultDeclaration: (node) => declaration(node.declaration as unknown as Declared),
    };
  },
};

// bad names what is wrong with type, or is undefined when nothing is. With
// unwrap, a promise is looked through, as a return is.
function bad(checker: ts.TypeChecker, type: ts.Type, unwrap: boolean, seen: Set<ts.Type>): string | undefined {
  if (seen.has(type)) {
    return undefined;
  }
  seen.add(type);
  if ((type.flags & typeFlagAny) !== 0) {
    return "any";
  }
  if ((type.flags & typeFlagUnknown) !== 0) {
    return "unknown";
  }
  if (type.isUnion() || type.isIntersection()) {
    for (const member of type.types) {
      const found = bad(checker, member, unwrap, seen);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
  if (unwrap) {
    const awaited = checker.getAwaitedType(type);
    if (awaited !== undefined && awaited !== type) {
      return bad(checker, awaited, false, seen);
    }
  }
  if (checker.isArrayType(type)) {
    const [element] = checker.getTypeArguments(type as ts.TypeReference);
    return element === undefined ? undefined : bad(checker, element, false, seen);
  }
  for (const index of checker.getIndexInfosOfType(type)) {
    if ((index.type.flags & (typeFlagAny | typeFlagUnknown)) !== 0) {
      return "an untyped record";
    }
  }
  return undefined;
}

// paramName is how a parameter is named in a message.
function paramName(param: unknown): string {
  const node = param as { type: string; name?: string; argument?: { name?: string }; left?: { name?: string } };
  return node.name ?? node.argument?.name ?? node.left?.name ?? "a pattern";
}

// FunctionLike is the part of a function node the rule reads, from the
// TypeScript parser's tree.
interface FunctionLike {
  params: unknown[];
  returnType?: unknown;
}

// Declared is the part of an exported declaration the rule reads, from the
// TypeScript parser's tree.
type Declared =
  | ({ type: "FunctionDeclaration" | "TSDeclareFunction"; id?: { name: string } | null } & FunctionLike)
  | {
      type: "VariableDeclaration";
      declarations: { id: { type: string; name?: string }; init?: ({ type: string } & FunctionLike) | null }[];
    }
  | {
      type: "ClassDeclaration";
      id?: { name: string } | null;
      body: { body: Member[] };
    }
  | { type: "TSInterfaceDeclaration" | "TSTypeAliasDeclaration"; id: { name: string } }
  | { type: "Other" };

interface Member {
  type: string;
  kind?: string;
  accessibility?: string;
  key?: { type: string; name?: string };
  value?: unknown;
}
