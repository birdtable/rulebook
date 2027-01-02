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

// A conftest entry reads the files of its rule's path scope, and no rule's `files`.
const paths = ['**/AGENTS.md', '**/CLAUDE.md', '**/agents-instructions.json']
const ids = jsonl('rulebook/scopes.jsonl').map((l) => Number(JSON.parse(l).scope_id.slice(2)))
const scope = `s-${Math.max(...ids) + 1}`
const tag = `path.${scope}`
append('rulebook/scopes.jsonl', { description: `[] [${paths.map((p) => JSON.stringify(p)).join(' ')}] []`, scope_id: scope })
append('rulebook/scope_tags.jsonl', { is_excluded: false, scope_id: scope, tag_id: tag })
append('rulebook/tags.jsonl', { description: paths.join(' '), dimension_id: 'path', tag_id: tag })
append('rulebook/tag_matchers.jsonl', ...paths.map((pattern) => ({ matcher_kind: 'path', pattern, tag_id: tag })))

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

const characters =
	' Characters are counted, not UTF-16 units, so a file with emoji counts a little lower; a CLAUDE.md that is a link to AGENTS.md counts twice; that CLAUDE.md only imports AGENTS.md is said by agents.instructions.2 and held by no entry.'
const utc = " The day is the run's own, in UTC."
const headingMisses =
	' Heading lines are compared whole, outside code fences; a line inside an HTML comment counts, and what a heading holds is not read.'

const entries = [
	{
		rule: 8,
		name: 'agents_instructions_no_limit',
		parts: ['_limit', 'no_limit'],
		file: 'AGENTS.md',
		misses: 'Fails where no one agents-instructions.json states a limit above 0.' + characters,
		good: size({ characters: 70 }),
		bad: size({}),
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
		misses: 'Fails on an exception without a higher limit, an owner, a reason or a real last day. The names are not checked against anyone.',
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
		misses: 'Fails where no one agents-instructions.json lists headings.',
		good: headings(list, both),
		bad: headings({}, both),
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
		parts: ['_headings', 'heading_missing'],
		file: 'AGENTS.md',
		misses: 'Fails where an AGENTS.md lacks a listed heading line.' + headingMisses,
		good: headings(list, both),
		bad: headings(list, '## Setup commands\n\n```\n## Traps\n```\n'),
	},
]

for (const e of entries) {
	const r = rule(e.rule)
	const number = Math.max(0, ...(r.pairs ?? []).map((p) => p.number)) + 1
	for (const side of ['good', 'bad']) {
		const dir = path.join('rulebook/pairs', r.id, String(number), side)
		fs.mkdirSync(dir, { recursive: true })
		for (const [name, text] of Object.entries(e[side])) fs.writeFileSync(path.join(dir, name), text)
	}
	r.scopes = [scope]
	r.pairs = [...(r.pairs ?? []), { number, target: 'prose' }]
	const rego = [`package gragas.${e.name}\n`, ...['_prelude', ...e.parts].map(part)].join('\n')
	r.bindings = [
		...(r.bindings ?? []),
		{
			tool: 'conftest',
			target: 'prose',
			entry: e.name,
			options: { rego, read: 'lines', ...(e.today ? { today: true } : {}) },
			severity: 'error',
			rung: 1,
			run_point: 'commit',
			pair: number,
			pair_path: e.file,
			misses: e.misses,
		},
	]
}

// A statement is prose, which no gragas command edits.
rule(8).statement =
	'Set a size limit for the AGENTS.md and CLAUDE.md of one folder together, and fail the gate when they pass it, unless a dated exception names a higher limit, an owner, a reason and a last day that has not passed.'

// A rule with no source is not promoted.
rule(8).sources ??= [{ ref: 'own-book-rows-second', backs: 'statement' }]
rule(8).reasoning.cons = [
	"agnix's entries hold its own fixed limits, not the project's; the project's limit and dated exceptions are held by conftest entries.",
	"The agnix pairs haven't been run.",
]
rule(9).reasoning.cons = ["The list is read from agents-instructions.json, a name the rulebook fixes."]

fs.writeFileSync(rulesFile, rows.map((r) => JSON.stringify(r)).join('\n') + '\n')
console.log(`added ${entries.length} entries, scope ${scope}`)
