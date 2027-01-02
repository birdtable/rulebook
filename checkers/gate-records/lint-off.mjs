// Which rules a lint config switches off, and whether a comment stands beside each. No config is run and no
// module is loaded: the text alone is read.

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|((?<=[(,=:[!&|?{};]\s*)\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*)|([A-Za-z0-9_$.@-]+)|(\s+)|([\s\S])/g;

// The tokens of a script or JSON text, the lines a comment touches and the lines that hold code.
function read(text) {
	const tokens = [];
	const commented = new Set();
	const coded = new Set();
	let line = 1;
	for (const [all, comment, string, regex, word, space, mark] of text.matchAll(TOKEN)) {
		const lines = all.split("\n").length - 1;
		if (comment !== undefined) for (let at = line; at <= line + lines; at++) commented.add(at);
		else if (space === undefined) {
			coded.add(line);
			if (string !== undefined) tokens.push({ kind: "string", value: string.slice(1, -1), line });
			else tokens.push({ kind: regex ? "regex" : word !== undefined ? "word" : "mark", value: all ?? mark, line });
		}
		line += lines;
	}
	return { tokens, commented, coded };
}

const is = (token, mark) => token?.kind === "mark" && token.value === mark;
const off = (token) => token?.kind === "string" && token.value === "off";
const none = (token) => token?.kind === "word" && (token.value === "0" || token.value === "null");

// The index after the bracket that closes the one at i.
function past(tokens, i) {
	let depth = 0;
	for (; i < tokens.length; i++) {
		if (tokens[i].kind !== "mark") continue;
		if ("([{".includes(tokens[i].value)) depth++;
		else if (")]}".includes(tokens[i].value) && --depth === 0) return i + 1;
	}
	return i;
}

// The rules switched off in the object that opens at i, which stands for rules or a group of them.
function object(tokens, i, deep, parent, found) {
	for (i++; i < tokens.length && !is(tokens[i], "}"); ) {
		const key = tokens[i];
		if (!is(tokens[i + 1], ":") || (key.kind !== "word" && key.kind !== "string")) {
			i = "([{".includes(key.value) && key.kind === "mark" ? past(tokens, i) : i + 1;
			continue;
		}
		const value = tokens[i + 2];
		const rule = key.value === "level" && parent ? parent : key;
		// A nought or null deeper in is an option of a rule, not its severity.
		const offs = (token) => off(token) || (deep === 0 && none(token));
		if (offs(value)) found.push({ rule: rule.value, lines: [rule.line, value.line] });
		else if (is(value, "[") && offs(tokens[i + 3])) found.push({ rule: rule.value, lines: [rule.line, tokens[i + 3].line] });
		if (is(value, "{")) object(tokens, i + 2, deep + 1, key, found);
		i = is(value, "{") || is(value, "[") ? past(tokens, i + 2) : i + 3;
	}
	return found;
}

function script(text) {
	const { tokens, commented, coded } = read(text);
	const found = [];
	for (let i = 0; i < tokens.length; i++) {
		if (tokens[i].value === "rules" && tokens[i].kind !== "mark" && is(tokens[i + 1], ":") && is(tokens[i + 2], "{")) {
			object(tokens, i + 2, 0, undefined, found);
		}
	}
	// A comment beside: on the rule's line, or alone on the line above it.
	const said = (line) => commented.has(line) || (commented.has(line - 1) && !coded.has(line - 1));
	return found.map(({ rule, lines }) => ({ rule, line: lines[0], said: lines.some(said) }));
}

// A YAML file: the names under disable and disabled-checks, `disabled: true`, and a rule under rules set to off.
function yaml(text) {
	const lines = text.split("\n");
	const comment = (at) => /(?:^|\s)#\s*\S/.test(lines[at] ?? "");
	const said = (at) => comment(at) || /^\s*#\s*\S/.test(lines[at - 1] ?? "");
	const found = [];
	let list;
	let rules;
	let child;
	let named;
	lines.forEach((raw, at) => {
		const code = raw.replace(/(^|\s)#.*$/, "").trimEnd();
		if (!code) return;
		const indent = code.length - code.trimStart().length;
		const item = /^\s*-\s+["']?([^"':]+)["']?$/.exec(code);
		const pair = /^\s*(?:-\s+)?["']?([^"':]+)["']?\s*:\s*(.*)$/.exec(code);
		const add = (rule) => found.push({ rule, line: at + 1, said: said(at) });
		if (list !== undefined && item && indent >= list) return add(item[1]);
		if (list !== undefined && indent <= list) list = undefined;
		if (rules !== undefined && indent <= rules) rules = undefined;
		if (!pair) return;
		const [, key, value] = pair;
		if (key === "name") named = value.replace(/^["']|["']$/g, "");
		if (key === "disable" || key === "disabled-checks") {
			if (!value) list = indent;
			else for (const name of value.replace(/^\[|\]$/g, "").split(",")) if (name.trim()) add(name.trim().replace(/^["']|["']$/g, ""));
		} else if (key === "disabled" && value === "true") add(named ?? "a rule");
		else if (key === "rules" && !value) [rules, child] = [indent, undefined];
		else if (rules !== undefined) {
			// As in a script: a nought or null deeper in is an option of a rule, not its severity.
			child ??= indent;
			if (/^["']?off["']?$/.test(value) || (indent === child && /^(?:null|~|0)$/.test(value))) add(key);
		}
	});
	return found;
}

export const switchedOff = (path, text) => (/\.ya?ml$/.test(path) || (/\.stylelintrc$/.test(path) && !text.trimStart().startsWith("{")) ? yaml(text) : script(text));
