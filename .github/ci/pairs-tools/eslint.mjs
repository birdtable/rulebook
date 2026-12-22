// Runs one example pair through ESLint with the preset as it ships, narrowed to the one rule: the bad file must
// be found by that rule with the expected message, and the good file must be clean. pairs-tools.sh copies this
// file and the preset beside the installed packages, which the preset imports, and places each side at the
// binding's pair_path below <work>/<side>.
//   node eslint.mjs <preset> <work> <rule key> <pair_path> <expected message>
import path from "node:path";
import { ESLint } from "eslint";

const [preset, work, key, pairPath, expected] = process.argv.slice(2);

const run = async (side) => {
  const cwd = `${work}/${side}`;
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: path.resolve(preset),
    // The preset asks for typed linting: its project is the pair's folder, not the preset's.
    overrideConfig: [{ files: ["**/*.tsx"], languageOptions: { parserOptions: { tsconfigRootDir: cwd } } }],
    ruleFilter: ({ ruleId }) => ruleId === key,
  });
  const config = await eslint.calculateConfigForFile(pairPath);
  const entry = config?.rules?.[key];
  if (entry === undefined) throw new Error(`the preset has no entry for ${key}`);
  const results = await eslint.lintFiles([pairPath]);
  return { entry, messages: results.flatMap((r) => r.messages) };
};

const show = (m) => `${m.fatal ? "fatal" : m.ruleId} at ${m.line}:${m.column}: ${m.message}`;
const { entry, messages: bad } = await run("bad");
const { messages: good } = await run("good");
const red = bad.length > 0 && bad.every((m) => m.ruleId === key && m.message.includes(expected));
console.log(`  options: ${JSON.stringify(entry)}`);
console.log(`  bad:  ${red ? "red" : "NOT AS EXPECTED"} ${bad.map(show).join(" | ") || "no message"}`);
console.log(`  good: ${good.length === 0 ? "clean" : `NOT CLEAN ${good.map(show).join(" | ")}`}`);
process.exit(red && good.length === 0 ? 0 : 1);
