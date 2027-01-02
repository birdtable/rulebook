import { runtimeGlobals } from "../src/runtime-globals/index.ts";
import { tester } from "./tester.ts";

const absent = (name: string) => ({ messageId: "absent", data: { name } });
const declared = (globals: Record<string, "readonly" | "off">) => ({ globals });

tester.run("runtime-globals", runtimeGlobals, {
  valid: [
    { code: `export const a = 1;`, filename: "src/a.ts" },
    { code: `process.exit(0);`, filename: "tools/run.cjs", languageOptions: declared({ process: "readonly" }) },
    { code: `run();`, filename: "public/theme.js", options: [{ browser: ["public"] }], languageOptions: declared({ window: "readonly" }) },
    { code: `/* global process */\nprocess.exit(0);`, filename: "tools/run.mjs" },
    { code: `run();`, filename: "public/theme.js", languageOptions: declared({ window: "readonly" }) },
  ],
  invalid: [
    { code: `run();`, filename: "tools/run.mjs", options: [{ browser: ["public"] }], languageOptions: declared({ window: "readonly" }), errors: [absent("process")] },
    { code: `run();`, filename: "tools/run.mjs", errors: [absent("process")] },
    { code: `run();`, filename: "tools/run.mjs", languageOptions: declared({ process: "off" }), errors: [absent("process")] },
    { code: `run();`, filename: "public/theme.js", options: [{ browser: ["public"] }], languageOptions: declared({ process: "readonly" }), errors: [absent("window")] },
  ],
});
