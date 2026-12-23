import { total } from "./total";
import { readFileSync } from "node:fs";
export const text = readFileSync(total, "utf8");
