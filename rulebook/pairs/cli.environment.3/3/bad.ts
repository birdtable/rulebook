import { once } from "node:events";

// At start-up, and for ever where the terminal never answers.
process.stdout.write("\x1b]11;?\x07");
export const background = String(await once(process.stdin, "data"));
