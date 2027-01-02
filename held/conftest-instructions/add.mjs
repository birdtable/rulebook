// Writes the conftest entries of agents.instructions.8 and .9 into the book: their path scope, their example pairs
// and their bindings. Run from the repository root, on a tree whose lock holds Conftest. add.sh runs it.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const part = (name) => fs.readFileSync(path.join(here, 'policies', `${name}.rego`), 'utf8')
const jsonl = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
const append = (file, ...rows) => fs.writeFileSync(file, [...jsonl(file), ...rows.map((r) => JSON.stringify(r))].join('\n') + '\n')

const rulesFile = 'rulebook/base/agents/rules/instructions.jsonl'
const rows = jsonl(rulesFile).map((l) => JSON.parse(l))
const rule = (n) => rows.find((r) => r.id === `agents.instructions.${n}`)
if (rows.some((r) => r.bindings?.some((b) => b.tool === 'conftest'))) throw new Error('already added')

// A project asks for each rule by its mark. A conftest entry reads the files of its rule's scope, and no rule's `files`.
const paths = ['**/AGENTS.md', '**/CLAUDE.md', '**/agents-instructions.json', '**/.gragas/pin.json']
const marks = [
	{ rule: 8, name: 'instruction-budget', about: 'A project that states a size limit for its instruction files, so the rule on that limit binds it.' },
	{ rule: 9, name: 'instruction-headings', about: 'A project that lists the headings its instruction files have, so the rule on those headings binds it.' },
]
const rowsOf = (file) => jsonl(`rulebook/${file}`).map((l) => JSON.parse(l))
for (const { name } of marks) {
	if (rowsOf('tags.jsonl').some((t) => t.tag_id === name)) throw new Error(`${name} is taken`)
}
// Each mark takes the next free place, each scope the next free id.
const words = (a) => a.map((w) => JSON.stringify(w)).join(' ')
for (const mark of marks) {
	const place = Math.max(0, ...rowsOf('tags.jsonl').filter((t) => t.dimension_id === 'mark').map((t) => t.position)) + 1
	const scope = `s-${Math.max(0, ...rowsOf('scopes.jsonl').map((r) => Number(r.scope_id.slice(2)))) + 1}`
	const tag = `path.${scope}`
	append(
		'rulebook/tags.jsonl',
		{ description: mark.about, dimension_id: 'mark', name: mark.name, position: place, tag_id: mark.name },
		{ description: paths.join(' '), dimension_id: 'path', tag_id: tag },
	)
	append('rulebook/tag_matchers.jsonl', ...paths.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: tag })))
	append('rulebook/scopes.jsonl', { description: `[] [${words(paths)}] [${words([mark.name])}]`, scope_id: scope })
	append('rulebook/scope_tags.jsonl', ...[mark.name, tag].map((tag_id) => ({ is_excluded: false, scope_id: scope, tag_id })))
	rule(mark.rule).scopes = [scope]
	mark.scope = scope
}

// The examples. The limit is 60 characters, and each file of `half` is 35.
const half = 'Keep it short, and say it once.\n\n\n\n'
const exception = { limit: 80, owner: 'docs', reason: 'split in progress', until: '2027-03-01' }
const json = (v) => JSON.stringify(v) + '\n'
const day = (today) => ({ 'today.json': json({ today }) })
const size = (settings, agents = half, claude = half) => ({
	'AGENTS.md': agents,
	'CLAUDE.md': claude,
	'agents-instructions.json': json(settings),
})
const excepted = { characters: 60, exceptions: { '.': exception } }
const list = { headings: ['## Setup commands', '## Traps'] }
const both = '## Setup commands\n\n## Traps\n'
const headings = (settings, agents) => ({
	...(agents === undefined ? {} : { 'AGENTS.md': agents }),
	'agents-instructions.json': json(settings),
})
const imported = '@AGENTS.md'
const lined = (claude) => ({
	...headings({ ...list, lines: { 'CLAUDE.md': [imported] } }, both),
	'CLAUDE.md': claude,
})
const mentioned = (agents) => headings({ ...list, mentions: { 'AGENTS.md': ['handbook'] } }, agents)

const characters =
	' Characters are counted, not UTF-16 units, so a file with emoji counts a little lower; a CLAUDE.md that is a link to AGENTS.md counts twice; that CLAUDE.md only imports AGENTS.md is said by agents.instructions.2 and held by no entry.'
const utc = " The day is the run's own, in UTC."
const headingMisses =
	' Heading lines are compared whole, outside code fences; a line inside an HTML comment counts, and what a heading holds is not read. A line that opens and closes three backticks is taken for the start of a fence, so the headings below it are reported missing.'

const entries = [
	{
		rule: 8,
		name: 'agents_instructions_no_limit',
		parts: ['_limit', 'no_limit'],
		file: 'AGENTS.md',
		misses: 'Fails where no one agents-instructions.json states a limit above 0. Settings that are there and state no limit are shown by no pair.' + characters,
		pairPath: '.gragas/pin.json',
		good: size({ characters: 70 }),
		bad: {},
	},
	{
		rule: 8,
		name: 'agents_instructions_no_date',
		parts: ['_day', '_today', 'no_date'],
		today: true,
		file: 'AGENTS.md',
		misses: 'Fails where the run hands over no one real date.' + utc,
		good: { ...size({ characters: 70 }), ...day('2027-03-01') },
		bad: size({ characters: 70 }),
	},
	{
		rule: 8,
		name: 'agents_instructions_exception_unwhole',
		parts: ['_limit', '_day', 'exception_unwhole'],
		file: 'agents-instructions.json',
		misses: 'Fails on an exception without a higher limit, an owner, a reason or a real last day. The names are not checked against anyone. Only the missing last day is shown by an example.',
		good: size(excepted),
		bad: size({ characters: 60, exceptions: { '.': { limit: 80, owner: 'docs', reason: 'split in progress' } } }),
	},
	{
		rule: 8,
		name: 'agents_instructions_exception_past',
		parts: ['_limit', '_day', '_today', 'exception_past'],
		today: true,
		file: 'agents-instructions.json',
		misses: "Fails from the day after an exception's last day." + utc,
		good: { ...size(excepted), ...day('2027-03-01') },
		bad: { ...size(excepted), ...day('2027-03-02') },
	},
	{
		rule: 8,
		name: 'agents_instructions_over',
		parts: ['_limit', 'over'],
		file: 'AGENTS.md',
		misses: 'Fails where AGENTS.md and CLAUDE.md of one folder pass the limit together, or the higher limit of its exception.' + characters,
		good: size(excepted),
		bad: size({ characters: 60 }),
	},
	{
		rule: 9,
		name: 'agents_instructions_no_list',
		parts: ['_headings', 'no_list'],
		file: 'AGENTS.md',
		misses: 'Fails where no one agents-instructions.json lists headings. Settings that are there and list none are shown by no pair.',
		pairPath: '.gragas/pin.json',
		good: headings(list, both),
		bad: {},
	},
	{
		rule: 9,
		name: 'agents_instructions_no_file_beside',
		parts: ['_headings', 'no_file_beside'],
		file: 'agents-instructions.json',
		misses: 'Fails where no AGENTS.md stands beside agents-instructions.json.',
		good: headings(list, both),
		bad: headings(list),
	},
	{
		rule: 9,
		name: 'agents_instructions_heading_missing',
		parts: ['_headings', '_fence', 'heading_missing'],
		file: 'AGENTS.md',
		misses: 'Fails where an AGENTS.md lacks a listed heading line.' + headingMisses,
		good: headings(list, both),
		bad: headings(list, '## Setup commands\n\n```\n## Traps\n```\n'),
	},
	{
		rule: 9,
		name: 'agents_instructions_line_missing',
		parts: ['_fence', '_listed', 'line_missing'],
		file: 'CLAUDE.md',
		misses:
			'Fails where a file that lines lists lacks a listed whole line outside code fences, is missing or is binary, and where lines is no lists of texts under AGENTS.md or CLAUDE.md. Only the missing line is shown by an example. A project without lines is not judged for them. A misspelt name of the setting itself is not seen.',
		good: lined(`${imported}  \n`),
		bad: lined(['```', imported, '```', ''].join('\n')),
	},
	{
		rule: 9,
		name: 'agents_instructions_mention_missing',
		parts: ['_listed', 'mention_missing'],
		file: 'AGENTS.md',
		misses:
			'Fails where a file that mentions lists lacks a listed text, is missing or is binary, and where mentions is no lists of texts under AGENTS.md or CLAUDE.md. Only the missing text is shown by an example. The text may stand anywhere, in a comment or a code fence too. A project without mentions is not judged for them. A misspelt name of the setting itself is not seen.',
		good: mentioned(`${both}\nRead the handbook.\n`),
		bad: mentioned(both),
	},
]

for (const e of entries) {
	const r = rule(e.rule)
	const number = Math.max(0, ...(r.pairs ?? []).map((p) => p.number)) + 1
	for (const side of ['good', 'bad']) {
		const dir = path.join('rulebook/pairs', r.id, String(number), side)
		// Every side holds a pin file, which only no_limit and no_list may judge.
	// And a file that sorts before the plugin's own placed one, where a report policy puts its failure.
		for (const [name, text] of Object.entries({ ...e[side], '.gragas/pin.json': '{}\n', '.github/dependabot.yml': 'version: 2\nupdates: []\n' })) {
			fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
			fs.writeFileSync(path.join(dir, name), text)
		}
	}
	r.pairs = [...(r.pairs ?? []), { number, target: 'config' }]
	const rego = [`package gragas.${e.name}\n`, ...['_prelude', ...e.parts].map(part)].join('\n')
	r.bindings = [
		...(r.bindings ?? []),
		{
			tool: 'conftest',
			target: 'config',
			entry: e.name,
			options: { rego, read: 'lines', ...(e.today ? { today: true } : {}) },
			severity: 'error',
			rung: 1,
			run_point: 'commit',
			pair: number,
			pair_path: e.pairPath ?? e.file,
			misses: `${e.misses} A project without the mark ${marks.find((m) => m.rule === e.rule).name} isn't judged.`,
		},
	]
}

// A rule with no source is not promoted.
rule(8).sources ??= [{ ref: 'own-book-rows-second', backs: 'statement' }]
rule(8).reasoning.cons = [
	"agnix's entries hold its own fixed limits, not the project's; the project's limit and dated exceptions are held by conftest entries.",
	"The agnix pairs haven't been run.",
	"The mark narrows the agnix entries too: a project without instruction-budget isn't bound by them.",
]
rule(9).reasoning.cons = [
	'The lists are read from agents-instructions.json, a name the rulebook fixes.',
	"A project without the mark instruction-headings isn't bound.",
]

const keys = 'id statement strength status origin files scopes tags reasoning sources relations pairs bindings'.split(' ')
const ordered = (r) => Object.fromEntries([...keys, ...Object.keys(r).filter((k) => !keys.includes(k))].filter((k) => k in r).map((k) => [k, r[k]]))
fs.writeFileSync(rulesFile, rows.map((r) => JSON.stringify(ordered(r))).join('\n') + '\n')
console.log(`added ${entries.length} entries, scopes ${marks.map((m) => m.scope).join(' and ')}`)
