// ts.type-safety.5: what a module exports names no any, unknown, raw JSON or
// untyped record. `core` names the core modules' files; left out, every file
// the config gives the rule is one. It reads types, not text, so an alias over a record is seen as the record.
import path from "node:path";
import type { Rule } from "eslint";
import type ts from "typescript";

const rule = "ts.type-safety.5";

// The parts of the parser's services the rule uses.
interface Services {
  program?: ts.Program | null;
  esTreeNodeToTSNodeMap?: { get(node: unknown): ts.Node };
  tsNodeToESTreeNodeMap?: { get(node: ts.Node): unknown };
}

// ts.SymbolFlags, written out so that loading the rule loads no TypeScript.
const enumLike = 8 | 256 | 128;
const valueSymbol = 1 | 2 | 16 | 32 | 512 | enumLike;
const typeSymbol = 32 | 64 | 524288;
const alias = 2097152;
// A class's built-in prototype, typed Box<any> for a generic Box.
const prototype = 4194304;

interface Found {
  where: string;
  what: string;
}

// judge walks one exported type and answers the first unparsed part of it.
function judge(checker: ts.TypeChecker, program: ts.Program) {
  const outside = (declaration: ts.Declaration): boolean => {
    const file = declaration.getSourceFile();
    return program.isSourceFileDefaultLibrary(file) || program.isSourceFileFromExternalLibrary(file);
  };
  // A member the language or a package declares is theirs, not this module's.
  const theirs = (declarations: readonly ts.Declaration[] | undefined): boolean =>
    declarations !== undefined && declarations.length > 0 && declarations.every(outside);
  // A package's type arguments are its own bookkeeping; the language's, as in
  // Promise<T> and Map<K, V>, are what the value holds.
  const packaged = (type: ts.Type): boolean => {
    const declarations = type.getSymbol()?.declarations ?? [];
    return declarations.length > 0 && declarations.every((d) => program.isSourceFileFromExternalLibrary(d.getSourceFile()));
  };
  const hidden = (member: ts.Symbol): boolean =>
    member.getName().startsWith("#") ||
    member.getName().startsWith("__#") ||
    (member.declarations ?? []).some((declaration) =>
      ((declaration as { modifiers?: readonly ts.Node[] }).modifiers ?? []).some((modifier) =>
        ["private", "protected"].includes(modifier.getText()),
      ),
    );
  const seen = new Set<ts.Type>();

  const walk = (type: ts.Type, where: string, at: ts.Node): Found | undefined => {
    const generic: boolean = type.isTypeParameter();
    if (seen.has(type) || generic) {
      return undefined;
    }
    seen.add(type);
    const text = checker.typeToString(type);
    if (text === "any" || text === "unknown") {
      return { where, what: text };
    }
    if (text === "object" || text === "Object" || text === "{}") {
      return { where, what: "an untyped record" };
    }
    if (type.isUnion()) {
      return first(type.types, (part) => walk(part, where, at));
    }
    if (type.isIntersection()) {
      // string & {} keeps the literals of a union in an editor: {} adds nothing.
      return first(
        type.types.filter((part) => checker.typeToString(part) !== "{}"),
        (part) => walk(part, where, at),
      );
    }
    // A string or number is no record, though its wrapper object has an index.
    if (checker.getApparentType(type) !== type) {
      return undefined;
    }
    // An array is its items, not a record of them.
    const list: boolean = checker.isArrayType(type) || checker.isTupleType(type);
    if (list) {
      return first(checker.getTypeArguments(type as ts.TypeReference), (argument) => walk(argument, `${where}<>`, at));
    }
    for (const index of checker.getIndexInfosOfType(type)) {
      const value = index.type;
      if (value === type || (value.isUnion() && value.types.includes(type))) {
        return { where, what: "raw JSON" };
      }
      const found = walk(value, `${where}[key]`, at);
      if (found) {
        return found.where === `${where}[key]` ? { where, what: "an untyped record" } : found;
      }
    }
    if ("target" in type && !packaged(type)) {
      const found = first(checker.getTypeArguments(type as ts.TypeReference), (argument) =>
        walk(argument, `${where}<>`, at),
      );
      if (found) {
        return found;
      }
    }
    if (!theirs(type.getSymbol()?.declarations)) {
      const signatures = [...type.getCallSignatures(), ...type.getConstructSignatures()];
      const found = first(signatures, (signature) => call(signature, where, at));
      if (found) {
        return found;
      }
    }
    return first(checker.getPropertiesOfType(type), (member) =>
      member.flags & prototype || theirs(member.declarations) || hidden(member)
        ? undefined
        : walk(checker.getTypeOfSymbolAtLocation(member, at), `${where}.${member.getName()}`, at),
    );
  };

  const call = (signature: ts.Signature, where: string, at: ts.Node): Found | undefined =>
    first(signature.getParameters(), (parameter) =>
      walk(checker.getTypeOfSymbolAtLocation(parameter, at), `${where}(${parameter.getName()})`, at),
    ) ?? walk(signature.getReturnType(), `${where}()`, at);

  return (symbol: ts.Symbol, name: string, at: ts.Node): Found | undefined => {
    seen.clear();
    const types: ts.Type[] = [];
    if (symbol.flags & typeSymbol) {
      types.push(checker.getDeclaredTypeOfSymbol(symbol));
    }
    if (symbol.flags & valueSymbol) {
      types.push(checker.getTypeOfSymbolAtLocation(symbol, at));
    }
    return first(types, (type) => walk(type, name, at));
  };
}

function first<T>(items: readonly T[], find: (item: T) => Found | undefined): Found | undefined {
  for (const item of items) {
    const found = find(item);
    if (found) {
      return found;
    }
  }
  return undefined;
}

export const parsedSignatures: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `an exported signature that names no parsed type (${rule})`,
    },
    schema: [
      {
        type: "object",
        additionalProperties: false,
        properties: { core: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, uniqueItems: true } },
      },
    ],
    messages: {
      unparsed: "{{where}} is {{what}}: parse it at the adapter into a named type (" + rule + ")",
    },
  },
  create(context) {
    const services = context.sourceCode.parserServices as Services;
    const { program, esTreeNodeToTSNodeMap: toTS, tsNodeToESTreeNodeMap: toES } = services;
    if (!program || !toTS || !toES) {
      // No types is no answer: the run fails, it does not pass.
      throw new Error(`rulebook/parsed-signatures needs type information: set parserOptions.projectService (${rule})`);
    }
    const core = (context.options[0] as { core?: string[] } | undefined)?.core;
    const own = path.relative(context.cwd, context.filename);
    if (core && !core.some((glob) => path.matchesGlob(own, glob))) {
      return {};
    }
    const checker = program.getTypeChecker();
    const find = judge(checker, program);
    return {
      "Program:exit"(node) {
        const file = toTS.get(node) as ts.SourceFile;
        const module = checker.getSymbolAtLocation(file);
        if (!module) {
          return;
        }
        for (const exported of checker.getExportsOfModule(module)) {
          const symbol = exported.flags & alias ? checker.getAliasedSymbol(exported) : exported;
          const found = find(symbol, exported.getName(), file);
          if (found) {
            // The export's own line here; a name from export * has none.
            const here = exported.declarations?.find((declaration) => declaration.getSourceFile() === file);
            const reported = (here && (toES.get(here) as Rule.Node | undefined)) ?? node;
            context.report({ node: reported, messageId: "unparsed", data: { ...found } });
          }
        }
      },
    };
  },
};
