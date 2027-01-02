// The query half of cli.environment.3: the terminal is asked a question only
// where its answer is drawn, never as a module loads, and never with no limit
// on the wait.
import path from "node:path";
import type { Rule, Scope } from "eslint";
import type { CallExpression, Identifier, Node } from "estree";
import { textOf, unwrap } from "../shared/syntax.ts";

const rule = "cli.environment.3";

// Options name the code that draws the terminal's output.
export interface Options {
  // rendering lists its files as globs, from the working folder. It defaults
  // to none, so every question is reported.
  rendering?: string[];
}

// The library functions that ask, by module. True is one whose wait the
// library ends itself, or that only sends the question.
const asks: Record<string, Record<string, boolean>> = {
  "terminal-kit": {
    getCursorLocation: true,
    getColor: true,
    getPalette: true,
    requestCursorLocation: true,
    requestColor: true,
    requestScreenSize: true,
  },
  "get-cursor-position": { sync: false, async: false },
  "ansi-escapes": { cursorGetPosition: false },
};

// The bytes of a question: the cursor's position, the device's attributes, the
// window's size, and the colours, which end in "?".
const query = /\u001B(?:\[(?:\??6n|[>=]?0?c|1[468]t)|\](?:1[0-9]|4;\d+);\?)/;

// Calls that hand their text back as data, so nothing is asked yet.
const conversions = new Set(["Buffer.from", "Object.freeze"]);

// A test states the questions it expects, and asks no terminal.
const test = /(?:^|\/)__tests__\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;

type Linked = Node & { parent?: Linked };

interface Question {
  node: Node;
  name: string;
  ends: boolean;
}

// terminalQuestion reports a question to the terminal outside the render
// files, one asked as a module loads or straight in main inside them, and one
// with no limit on the wait anywhere.
export const terminalQuestion: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: `a question to the terminal outside the render code, at start-up or with no limit on the wait (${rule})`,
    },
    schema: [
      {
        type: "object",
        properties: {
          rendering: { type: "array", items: { type: "string", minLength: 1 }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      outside: `{{name}} asks the terminal outside the render code: ask where the answer is drawn (${rule})`,
      start: `{{name}} asks the terminal at start-up: ask when the output that needs the answer is drawn (${rule})`,
      wait: `{{name}} asks the terminal and may wait for ever: set a timeout on the answer (${rule})`,
    },
  },
  create(context) {
    const options: Options = context.options[0] ?? {};
    const file = path.relative(context.cwd, path.resolve(context.cwd, context.filename));
    if (test.test(file.replaceAll(path.sep, "/"))) {
      return {};
    }
    const inside = (options.rendering ?? []).some((glob) => path.matchesGlob(file, glob));
    const source = context.sourceCode;

    const variableOf = (node: Identifier): Scope.Variable | undefined => {
      for (let scope: Scope.Scope | null = source.getScope(node); scope !== null; scope = scope.upper) {
        const found = scope.set.get(node.name);
        if (found !== undefined) {
          return found;
        }
      }
      return undefined;
    };
    const isGlobal = (node: Identifier): boolean => (variableOf(node)?.defs.length ?? 0) === 0;

    // valueOf is the value a name is given once, where the file states it.
    const valueOf = (variable: Scope.Variable | undefined): Node | undefined => {
      const [def, ...more] = variable?.defs ?? [];
      if (def?.type !== "Variable" || more.length > 0 || def.node.id.type !== "Identifier" || !def.node.init) {
        return undefined;
      }
      const writes = variable?.references.filter((r) => r.isWrite()) ?? [];
      return writes.length === 1 ? (def.node.init as Node) : undefined;
    };

    // stated is a text with each part the source doesn't state read as "0", as
    // a colour's number would stand there.
    const stated = (wrapped: Node, seen = new Set<Node>()): string => {
      const node = unwrap(wrapped);
      if (seen.has(node)) {
        return "0";
      }
      const below = new Set(seen).add(node);
      if (node.type === "TemplateLiteral") {
        return node.quasis
          .map((quasi, i) => {
            const part = node.expressions[i];
            return (quasi.value.cooked ?? "") + (part === undefined ? "" : stated(part, below));
          })
          .join("");
      }
      if (node.type === "BinaryExpression" && node.operator === "+") {
        return stated(node.left as Node, below) + stated(node.right, below);
      }
      if (node.type === "Identifier") {
        const value = valueOf(variableOf(node));
        return value === undefined ? "0" : stated(value, below);
      }
      return textOf(node) ?? "0";
    };

    // moduleOf is the module a value was taken from: an import, a require, or a
    // member or a call of either.
    const moduleOf = (wrapped: Node, seen = new Set<Node>()): string | undefined => {
      const node = unwrap(wrapped);
      if (seen.has(node)) {
        return undefined;
      }
      seen.add(node);
      switch (node.type) {
        case "Identifier": {
          const def = variableOf(node)?.defs[0];
          if (def?.type === "ImportBinding") {
            return String(def.parent.source.value);
          }
          return def?.type === "Variable" && def.node.init ? moduleOf(def.node.init as Node, seen) : undefined;
        }
        case "MemberExpression":
          return moduleOf(node.object as Node, seen);
        case "AwaitExpression":
          return moduleOf(node.argument, seen);
        case "ImportExpression":
          return textOf(node.source);
        case "NewExpression":
          return moduleOf(node.callee as Node, seen);
        case "CallExpression":
          if (node.callee.type === "Identifier" && node.callee.name === "require" && isGlobal(node.callee)) {
            return textOf(node.arguments[0] as Node | undefined);
          }
          return moduleOf(node.callee as Node, seen);
        default:
          return undefined;
      }
    };

    // importedName is the name a module exports what a variable stands for under.
    const importedName = (variable: Scope.Variable): string | undefined => {
      const [def] = variable.defs;
      if (def?.type === "ImportBinding" && def.node.type === "ImportSpecifier") {
        const { imported } = def.node;
        return imported.type === "Identifier" ? imported.name : String(imported.value);
      }
      if (def?.type === "Variable" && def.node.id.type === "ObjectPattern") {
        for (const property of def.node.id.properties) {
          if (property.type === "Property" && property.value === def.name) {
            return keyOf(property.key as Node, property.computed);
          }
        }
      }
      return undefined;
    };

    const questions: Question[] = [];
    const calls: CallExpression[] = [];

    const ask = (node: Node, name: string | undefined, module: string | undefined) => {
      const known = module !== undefined && Object.hasOwn(asks, module) ? asks[module] : undefined;
      if (name !== undefined && known !== undefined && Object.hasOwn(known, name)) {
        questions.push({ node, name, ends: known[name] === true });
      }
    };

    const text = (node: Node) => {
      const { parent } = node as Linked;
      // The whole text is asked once, at its outermost part.
      const joined = parent?.type === "TemplateLiteral" || (parent?.type === "BinaryExpression" && parent.operator === "+");
      if (!joined && query.test(stated(node))) {
        questions.push({ node, name: "this text", ends: false });
      }
    };

    return {
      Literal: text,
      TemplateLiteral: text,
      BinaryExpression(node) {
        if (node.operator === "+") {
          text(node);
        }
      },
      CallExpression(node) {
        calls.push(node);
      },
      MemberExpression(node) {
        ask(node, keyOf(node.property as Node, node.computed), moduleOf(node.object as Node));
      },
      "Program:exit"() {
        for (const variable of source.scopeManager.scopes.flatMap((scope) => scope.variables)) {
          const name = importedName(variable);
          if (name !== undefined) {
            const from = moduleOf(variable.identifiers[0] as Node);
            for (const reference of variable.references.filter((r) => r.isRead())) {
              ask(reference.identifier as Node, name, from);
            }
          }
        }
        judge();
      },
    };

    // judge reports, once the whole file is read.
    function judge(): void {
      const report = (node: Node, messageId: string, name: string) => context.report({ node, messageId, data: { name } });
      const isCalled = (node: Linked): boolean => node.parent?.type === "CallExpression" && node.parent.callee === node;

      // unitOf is the outermost function a node runs in, undefined as the module loads.
      const unitOf = (node: Node): Linked | undefined => {
        let unit: Linked | undefined;
        for (let at = (node as Linked).parent; at; at = at.parent) {
          if ((/Function/.test(at.type) && !isCalled(at)) || (at.type === "PropertyDefinition" && !at.static)) {
            unit = at;
          }
        }
        return unit;
      };

      // holder is the variable whose value holds a question and does nothing with it.
      const holder = (node: Node): Scope.Variable | undefined => {
        let at = node as Linked;
        for (let up = at.parent; up; at = up, up = up.parent) {
          if (up.type === "VariableDeclarator") {
            return up.init === at ? source.scopeManager.getDeclaredVariables(up as never)[0] : undefined;
          }
          const converts = up.type === "CallExpression" && up.callee !== at && conversions.has(source.getText(up.callee as never));
          if (!converts && !/^(?:ObjectExpression|ArrayExpression|Property|TS\w+)$/.test(up.type)) {
            return undefined;
          }
        }
        return undefined;
      };

      // functionOf is the function of this file a name or this.name stands for.
      const functionOf = (wrapped: Node): Linked | undefined => {
        const node = unwrap(wrapped) as Linked;
        if (node.type === "Identifier") {
          const variable = variableOf(node);
          const def = variable?.defs[0];
          const value = def?.type === "FunctionName" ? (def.node as Linked) : (valueOf(variable) as Linked | undefined);
          return value && /Function/.test(value.type) ? value : undefined;
        }
        if (node.type !== "MemberExpression" || node.object.type !== "ThisExpression") {
          return undefined;
        }
        const name = keyOf(node.property as Node, node.computed);
        for (let at = node.parent; at; at = at.parent) {
          if (at.type === "ClassBody") {
            const member = at.body.find((m) => m.type === "MethodDefinition" && keyOf(m.key as Node, m.computed) === name);
            return member?.type === "MethodDefinition" ? (member.value as Linked) : undefined;
          }
        }
        return undefined;
      };

      const limited = new Set<Linked | undefined>();
      const callsOf = new Map<Linked | undefined, Linked[]>();
      const callersOf = new Map<Linked, (Linked | undefined)[]>();
      for (const call of calls) {
        const unit = unitOf(call);
        if (limits(call)) {
          limited.add(unit);
        }
        const target = functionOf(call.callee as Node);
        if (target) {
          callsOf.set(unit, [...(callsOf.get(unit) ?? []), target]);
          callersOf.set(target, [...(callersOf.get(target) ?? []), unit]);
        }
      }

      const setsLimit = (unit: Linked | undefined, seen = new Set<Linked | undefined>()): boolean => {
        if (limited.has(unit)) {
          return true;
        }
        seen.add(unit);
        return (callsOf.get(unit) ?? []).some((target) => !seen.has(target) && setsLimit(target, seen));
      };
      // onlyCalled answers whether this file's calls are all there is to a function.
      const onlyCalled = (unit: Linked): boolean => {
        const holds = unit.parent?.type === "VariableDeclarator" ? unit.parent : unit;
        if (holds.type !== "VariableDeclarator" && holds.type !== "FunctionDeclaration") {
          return false;
        }
        const outer = holds.type === "VariableDeclarator" ? holds.parent?.parent : holds.parent;
        const [variable] = source.scopeManager.getDeclaredVariables(holds as never);
        return (
          !/^Export/.test(outer?.type ?? "") &&
          (variable?.references ?? []).every((r) => r.init === true || isCalled(r.identifier as Linked))
        );
      };
      const bounded = (unit: Linked | undefined, seen = new Set<Linked>()): boolean => {
        if (setsLimit(unit)) {
          return true;
        }
        if (unit === undefined || !onlyCalled(unit)) {
          return false;
        }
        // One caller with no limit ends the walk, so a unit met again has passed or is still being judged.
        if (seen.has(unit)) {
          return true;
        }
        seen.add(unit);
        const callers = (callersOf.get(unit) ?? []).filter((caller) => caller !== unit);
        return callers.length > 0 && callers.every((caller) => bounded(caller, seen));
      };

      // A question held by a variable is asked where the variable is used.
      const held = new Set<Scope.Variable>();
      const asked: Question[] = [];
      for (const question of questions) {
        if (!inside) {
          report(question.node, "outside", question.name);
        }
        const variable = question.name === "this text" ? holder(question.node) : undefined;
        if (variable === undefined) {
          asked.push(question);
        } else if (!held.has(variable)) {
          held.add(variable);
          for (const reference of variable.references.filter((r) => r.isRead())) {
            const use = reference.identifier as Linked;
            // A use that builds a longer text was read with that text.
            const joined = use.parent?.type === "TemplateLiteral" || use.parent?.type === "BinaryExpression";
            if (!joined && !/^(?:Export|TS)/.test(use.parent?.type ?? "")) {
              asked.push({ node: use, name: variable.name, ends: false });
            }
          }
        }
      }

      const asking = new Set(asked.map(({ node }) => unitOf(node)));
      const asksWhenCalled = (unit: Linked, seen = new Set<Linked>()): boolean => {
        seen.add(unit);
        return asking.has(unit) || (callsOf.get(unit) ?? []).some((target) => !seen.has(target) && asksWhenCalled(target, seen));
      };
      const isMain = (unit: Linked): boolean =>
        unit.type === "FunctionDeclaration" && unit.id?.name === "main" && (callersOf.get(unit) ?? []).includes(undefined);

      for (const { node, name, ends } of asked) {
        const unit = unitOf(node);
        if (inside && (unit === undefined || isMain(unit))) {
          report(node, "start", name);
        }
        if (!ends && !bounded(unit)) {
          report(node, "wait", name);
        }
      }
      for (const call of inside ? calls : []) {
        const target = unitOf(call) === undefined ? functionOf(call.callee as Node) : undefined;
        // Everything a program does is below main, so main is judged by its own questions.
        if (target && !isMain(target) && asksWhenCalled(target)) {
          report(call, "start", source.getText(call.callee as never));
        }
      }
    }

    // limits answers whether a call sets a limit on a wait: a timer, a signal
    // that times out, or a timeout among its options.
    function limits(call: CallExpression): boolean {
      const name = source.getText(call.callee as never).replace(/^(?:globalThis|window)\./, "");
      if (name === "AbortSignal.timeout" || name === "setTimeout") {
        return true;
      }
      return call.arguments.some((argument) => {
        const node = unwrap(argument as Node);
        return (
          node.type === "ObjectExpression" &&
          node.properties.some((p) => p.type === "Property" && keyOf(p.key as Node, p.computed) === "timeout" && !forEver(p.value as Node))
        );
      });
    }
  },
};

// forEver answers whether a timeout's value is one that ends nothing.
function forEver(wrapped: Node): boolean {
  const node = unwrap(wrapped);
  return (
    (node.type === "Literal" && (node.value === null || node.value === 0 || node.value === false)) ||
    (node.type === "Identifier" && (node.name === "undefined" || node.name === "Infinity")) ||
    (node.type === "UnaryExpression" && node.operator === "-")
  );
}

// keyOf is a member's name when the source states it.
function keyOf(key: Node, computed: boolean): string | undefined {
  return !computed && key.type === "Identifier" ? key.name : textOf(key);
}
