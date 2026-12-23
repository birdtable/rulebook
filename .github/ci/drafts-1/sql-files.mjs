// Holds two things that a project's SQL files show by themselves:
//
//   --migrations <file>...  an expand migration says when the old column or
//     table goes and who reads it, and past that date a later migration has
//     dropped it:
//       -- contract-by: 2027-01-31 column orders.legacy_total
//       -- contract-by: 2027-01-31 table orders_old
//       -- readers: the api of the release before this one
//   --schema <file>...  every table of a SQLite schema is STRICT.
//
//   node check.mjs [--migrations] [--schema] [--today YYYY-MM-DD]
//
// Migrations are read in the order of their file names, numbers as numbers.
// Exit 0 with no finding, 1 with findings, 2 when an input cannot be read.
import { readFileSync, realpathSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const token =
  /(--[^\n]*)|(\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*(?:'|$))|(\$([A-Za-z_]\w*)?\$[\s\S]*?(?:\$\5\$|$))|("(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\])|([A-Za-z_]\w*)|(\s+)|([\s\S])/g;

// scan answers a text's statements, each a list of words and marks, and its
// comments. A string's text is in neither, so SQL quoted in one is not read.
export function scan(text) {
  const statements = [];
  const comments = [];
  let words = [];
  let line = 1;
  const end = () => {
    if (words.length > 0) {
      statements.push(words);
    }
    words = [];
  };
  for (const [all, comment, block, string, dollar, , quoted, word, space, mark] of text.matchAll(token)) {
    if (comment !== undefined) {
      comments.push({ text: comment.slice(2).trim(), line });
    } else if (block !== undefined) {
      comments.push({ text: block.slice(2).replace(/\*\/$/, "").replace(/^[\s*]+/, "").trim(), line, block: true });
    } else if (string !== undefined || dollar !== undefined) {
      words.push({ text: "''", line });
    } else if (quoted !== undefined) {
      words.push({ text: quoted.slice(1, -1), line, quoted: true });
    } else if (word !== undefined) {
      words.push({ text: word.toLowerCase(), line });
    } else if (mark === ";") {
      end();
    } else if (space === undefined && mark !== undefined) {
      words.push({ text: mark, line });
    }
    line += all.split("\n").length - 1;
  }
  end();
  return { statements, comments };
}

const is = (word, text) => word !== undefined && !word.quoted && word.text === text;

// reader steps through one statement.
function reader(words) {
  let at = 0;
  return {
    peek: () => words[at],
    take(...texts) {
      if (texts.every((text, i) => is(words[at + i], text))) {
        at += texts.length;
        return true;
      }
      return false;
    },
    // name reads a table's name, without the schema public or main.
    name() {
      const parts = [];
      do {
        if (words[at] === undefined) {
          break;
        }
        parts.push(words[at++].text);
      } while (this.take("."));
      if (parts.length > 1 && (parts[0] === "public" || parts[0] === "main")) {
        parts.shift();
      }
      return parts.join(".");
    },
    skip: () => words[at++],
  };
}

// dropped answers what a statement removes, as "table t" and "column t.c".
export function dropped(words) {
  const read = reader(words);
  const found = [];
  if (read.take("drop", "table")) {
    read.take("if", "exists");
    do {
      found.push(`table ${read.name()}`);
    } while (read.take(","));
  } else if (read.take("alter", "table")) {
    read.take("if", "exists");
    read.take("only");
    const table = read.name();
    let depth = 0;
    let starts = true;
    while (read.peek() !== undefined) {
      if (starts && depth === 0 && read.take("drop")) {
        const column = read.take("column");
        read.take("if", "exists");
        if (column || !["constraint", "default", "not", "identity", "expression"].some((w) => is(read.peek(), w))) {
          found.push(`column ${table}.${read.name()}`);
        }
        starts = false;
        continue;
      }
      const word = read.skip();
      depth += is(word, "(") ? 1 : is(word, ")") ? -1 : 0;
      starts = depth === 0 && is(word, ",");
    }
  }
  return found;
}

// loose answers the table a CREATE TABLE makes without STRICT, or nothing.
export function loose(words) {
  const read = reader(words);
  if (!read.take("create")) {
    return undefined;
  }
  if (!read.take("temp")) {
    read.take("temporary");
  }
  if (!read.take("table")) {
    return undefined;
  }
  read.take("if", "not", "exists");
  const name = read.name();
  // SQLite's own tables stand in a dumped schema and take no STRICT.
  if (/(^|\.)sqlite_/i.test(name)) {
    return undefined;
  }
  const close = words.findLastIndex((word) => is(word, ")"));
  const strict = close >= 0 && words.slice(close + 1).some((word) => is(word, "strict"));
  return strict ? undefined : { name, line: words[0].line };
}

const day = (text) => {
  const at = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(text);
};

const target = (kind, name) => {
  const parts = name.toLowerCase().split(".");
  if (parts.length > 1 && (parts[0] === "public" || parts[0] === "main") && parts.length > (kind === "column" ? 2 : 1)) {
    parts.shift();
  }
  return `${kind} ${parts.join(".")}`;
};

// leftovers checks migrations, given as { path, text }, against today.
export function leftovers(files, today) {
  const order = [...files].sort((a, b) => basename(a.path).localeCompare(basename(b.path), "en", { numeric: true }));
  const read = order.map((file) => ({ path: file.path, ...scan(file.text) }));
  const found = [];
  read.forEach((file, i) => {
    const marks = file.comments.filter((c) => (c.block ? /^[\s*]*contract-by\b/im : /^contract-by\b/i).test(c.text));
    if (marks.length === 0) {
      return;
    }
    if (!file.comments.some((comment) => !comment.block && /^readers:\s*\S/i.test(comment.text))) {
      found.push(`${file.path}: it has contract-by and no "readers:" line naming who is alive during the deploy`);
    }
    // A table's or column's name is matched in any case, as the header's is.
    const later = new Set(read.slice(i + 1).flatMap((next) => next.statements.flatMap(dropped).map((what) => what.toLowerCase())));
    for (const mark of marks) {
      if (mark.block) {
        found.push(`${file.path}:${mark.line}: write contract-by in a "--" comment, one line for each column or table`);
        continue;
      }
      const parts = /^contract-by:\s*(\d{4}-\d{2}-\d{2})\s+(column|table)\s+([\w.]+)$/i.exec(mark.text);
      if (parts === null || !day(parts[1]) || (parts[2].toLowerCase() === "column" && !parts[3].includes("."))) {
        found.push(`${file.path}:${mark.line}: write "contract-by: YYYY-MM-DD column <table>.<column>" or "... table <name>"`);
        continue;
      }
      const [, date, kind, name] = parts;
      const what = target(kind.toLowerCase(), name);
      const table = `table ${what.slice(what.indexOf(" ") + 1, what.lastIndexOf("."))}`;
      const gone = later.has(what) || (kind.toLowerCase() === "column" && later.has(table));
      if (date < today && !gone) {
        found.push(`${file.path}:${mark.line}: ${what} was to be gone by ${date}, and no later migration drops it`);
      }
    }
  });
  return found;
}

// loosened checks schema files, given as { path, text }.
export function loosened(files) {
  return files.flatMap((file) =>
    scan(file.text)
      .statements.map(loose)
      .filter((table) => table !== undefined)
      .map((table) => `${file.path}:${table.line}: table ${table.name} is not STRICT`),
  );
}

function main(args) {
  let found;
  try {
    const { values, positionals, tokens } = parseArgs({
      args,
      allowPositionals: true,
      tokens: true,
      options: { migrations: { type: "boolean" }, schema: { type: "boolean" }, today: { type: "string" } },
    });
    if (!values.migrations && !values.schema) {
      throw new Error("name --migrations or --schema, each followed by its files");
    }
    const today = values.today ?? new Date().toISOString().slice(0, 10);
    if (!day(today)) {
      throw new Error(`--today ${today} is not a date`);
    }
    const lists = { migrations: [], schema: [] };
    let list;
    for (const part of tokens) {
      if (part.kind === "option" && part.name in lists) {
        list = lists[part.name];
      } else if (part.kind === "positional") {
        if (list === undefined) {
          throw new Error(`${part.value}: it stands before --migrations and --schema`);
        }
        list.push({ path: part.value, text: readFileSync(part.value, "utf8") });
      }
    }
    for (const [name, files] of Object.entries(lists)) {
      // A pattern that matched nothing must not pass as a clean run.
      if (values[name] && files.length === 0) {
        throw new Error(`--${name} has no file after it (${positionals.length} files in all)`);
      }
    }
    found = [...leftovers(lists.migrations, today), ...loosened(lists.schema)];
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  for (const line of found) {
    console.log(line);
  }
  return found.length === 0 ? 0 : 1;
}

// Node resolves symlinks in import.meta.url and leaves them in argv, so both are
// compared resolved: unequal, the command would exit 0 having checked nothing.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
