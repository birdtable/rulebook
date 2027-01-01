import { terminalQuestion } from "../src/terminal-question/index.ts";
import { tester } from "./tester.ts";

const options = [{ rendering: ["internal/ui/**"] }];
const filename = "internal/ui/background.ts";
const elsewhere = "src/main.ts";
const found = (messageId: string, name = "this text") => ({ messageId, data: { name } });
const ask = String.raw`process.stdout.write("\x1b]11;?\x07");`;

tester.run("terminal-question", terminalQuestion, {
  valid: [
    // A text that asks nothing, and a question that is only held.
    { code: String.raw`process.stdout.write("\x1b[31m");`, filename: elsewhere, options },
    { code: String.raw`export const query = "\x1b[6n";`, filename, options },
    { code: String.raw`const query = Buffer.from("\x1b[6n"); export { query };`, filename, options },
    // A test file.
    { code: ask, filename: "src/ask.test.ts", options },
    { code: ask, filename: "src/__tests__/ask.ts", options },
    // A limit in the function, in one it calls, and in every caller.
    { code: `export function ask() { ${ask} setTimeout(stop, 100); }`, filename, options },
    { code: `export async function ask() { ${ask} await once(stdin, "data", { signal: AbortSignal.timeout(100) }); }`, filename, options },
    { code: `export function ask() { ${ask} return read({ timeout: 100 }); }`, filename, options },
    { code: `export function ask() { ${ask} return within(); } function within() { setTimeout(stop, 100); }`, filename, options },
    { code: `export function ask() { send(); setTimeout(stop, 100); } function send() { ${ask} }`, filename, options },
    { code: `export function show() { draw(); setTimeout(stop, 100); } function draw() { send(); send(); } function send() { ${ask} }`, filename, options },
    { code: `export function show() { draw(); setTimeout(stop, 100); } function draw() { one(); two(); } function one() { send(); } function two() { send(); } function send() { ${ask} }`, filename, options },
    { code: `export const ask = () => { send(); setTimeout(stop, 100); }; const send = () => { ${ask} };`, filename, options },
    { code: `export class Screen { ask() { ${ask} return this.within(); } within() { setTimeout(stop, 100); } }`, filename, options },
    // The library ends the wait, and main draws through another function.
    { code: `import { terminal } from "terminal-kit"; export const at = () => terminal.getCursorLocation();`, filename, options },
    { code: `import { terminal } from "terminal-kit"; function main() { draw(); } function draw() { terminal.getColor(1); } main();`, filename, options },
    // Another module's function of the same name.
    { code: `import { sync } from "./files.js"; sync();`, filename: elsewhere, options },
    { code: `import { map } from "./map.js"; map.getCursorLocation();`, filename: elsewhere, options },
  ],
  invalid: [
    // Outside the render code: held, asked, and by each library.
    { code: String.raw`const query = "\x1b]11;?\x07";`, filename: elsewhere, options, errors: [found("outside")] },
    { code: String.raw`const query = "\x1b[6n";`, filename: "internal/ui-old/a.ts", options, errors: [found("outside")] },
    { code: String.raw`const query = "\x1b[6n";`, filename: elsewhere, errors: [found("outside")] },
    { code: String.raw`const query = "\x1b[6n";`, filename: "src/latest.ts", options, errors: [found("outside")] },
    { code: `export function ask() { ${ask} }`, filename: elsewhere, options, errors: [found("outside"), found("wait")] },
    { code: `import termkit from "terminal-kit"; export const at = () => termkit.terminal.getColor(1);`, filename: elsewhere, options, errors: [found("outside", "getColor")] },
    { code: `const term = require("terminal-kit").terminal; term["getPalette"]();`, filename: elsewhere, options, errors: [found("outside", "getPalette")] },
    { code: `const { sync: where } = require("get-cursor-position"); export const at = () => where();`, filename: elsewhere, options, errors: [found("outside", "sync"), found("wait", "sync")] },
    // As the module loads: straight, through a helper, in a function called there, in a static member and in main.
    { code: `${ask} setTimeout(stop, 100);`, filename, options, errors: [found("start")] },
    { code: `export const dark = ask(); function ask() { ${ask} setTimeout(stop, 100); }`, filename, options, errors: [found("start", "ask")] },
    { code: `(async () => { ${ask} setTimeout(stop, 100); })();`, filename, options, errors: [found("start")] },
    { code: `import { terminal } from "terminal-kit"; class Screen { static at = terminal.getCursorLocation(); }`, filename, options, errors: [found("start", "getCursorLocation")] },
    { code: `import { terminal } from "terminal-kit"; function main() { terminal.getColor(1); } main();`, filename, options, errors: [found("start", "getColor")] },
    // For ever.
    { code: `export function ask() { ${ask} }`, filename, options, errors: [found("wait")] },
    { code: `import { sync } from "get-cursor-position"; export const at = () => sync();`, filename, options, errors: [found("wait", "sync")] },
    { code: `import escapes from "ansi-escapes"; export const at = () => write(escapes.cursorGetPosition);`, filename, options, errors: [found("wait", "cursorGetPosition")] },
    { code: `export function ask() { ${ask} return read({ timeout: 0 }); }`, filename, options, errors: [found("wait")] },
    { code: `export function ask() { ${ask} return read({ timeout: undefined }); }`, filename, options, errors: [found("wait")] },
    { code: `export function ask() { ${ask} return read({ timeout: Infinity }); }`, filename, options, errors: [found("wait")] },
    { code: `export function send() { ${ask} } function bounded() { send(); setTimeout(stop, 100); }`, filename, options, errors: [found("wait")] },
    { code: `function send() { ${ask} } export { send }; function bounded() { send(); setTimeout(stop, 100); }`, filename, options, errors: [found("wait")] },
    { code: `function send() { ${ask} } export const one = () => { send(); setTimeout(stop, 100); }; export const two = () => send();`, filename, options, errors: [found("wait")] },
    { code: `export function show() { draw(); setTimeout(stop, 100); } export function late() { draw(); } function draw() { send(); send(); } function send() { ${ask} }`, filename, options, errors: [found("wait")] },
    // The bytes, however the file states them.
    { code: String.raw`const query = "\x1b[c"; export const ask = () => write(query);`, filename, options, errors: [found("wait", "query")] },
    { code: String.raw`const all = { at: "\x1b[6n" }; export const ask = () => write(all.at);`, filename, options, errors: [found("wait", "all")] },
    { code: "const esc = '\\u001b'; export const ask = (n: number) => write(`${esc}]4;${n};?`);", filename, options, errors: [found("wait")] },
    { code: String.raw`export const ask = () => write("\x1b" + "[18t");`, filename, options, errors: [found("wait")] },
    { code: String.raw`export const ask = () => write("\u{1b}[>c" as string);`, filename, options, errors: [found("wait")] },
  ],
});
