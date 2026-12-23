import { readFileSync } from "node:fs";
import { total } from "./total";
export const text = readFileSync(total, "utf8");
