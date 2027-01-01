// gates.plants.6: a lint run with a fatal parse error is a failure. A file the linter could not parse had no rule
// run over it. A message with no ruleId that is not fatal (an unused disable comment, an ignored file) is no parse
// error and is left.

// report is the made report as check.mjs reads it: its rows by the file's path in the project.
export function fatal(x, { rows }) {
	for (const { file, messages } of rows) {
		const first = messages.find((message) => message.fatal === true);
		if (first) x.at(file, first.line ?? 1, `the linter could not parse the file: ${first.message}`);
	}
}
