import { comparesContract } from "../src/compares-contract/index.ts";
import { tester } from "./tester.ts";

const filename = "src/client.ts";
const options = [{ client: filename }];
const never = [{ messageId: "never", data: { field: "contract" } }];

tester.run("compares-contract", comparesContract, {
  valid: [
    { code: `if (answer?.contract !== CONTRACT) reload();`, filename, options },
    { code: `async function f(r) { if ((await r.json()).contract !== CONTRACT) reload(); }`, filename, options },
    { code: `if (read().contract !== CONTRACT) reload();`, filename, options },
    { code: `if (answer.contract !== CONTRACT) reload();`, filename, options },
    { code: `const same = contract === answer.number;`, filename, options },
    { code: `pair(answer.contract);`, filename, options },
    { code: `switch (answer.contract) { case CONTRACT: draw(answer); break; default: reload(); }`, filename, options },
    { code: `if (answer.version != VERSION) reload();`, filename, options: [{ client: filename, field: "version" }] },
    { code: `draw(answer);`, filename: "src/view.ts", options },
    { code: `draw(answer);`, filename },
  ],
  invalid: [
    { code: `switch (answer.kind) { default: draw(answer); }`, filename, options, errors: never },
    { code: `if (answer?.other !== CONTRACT) reload();`, filename, options, errors: never },
    { code: `draw(answer);`, filename, options, errors: never },
    { code: `const seen = answer.contract; if (answer.contract > 1) draw(answer);`, filename, options, errors: never },
  ],
});
