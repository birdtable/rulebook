import { total } from "./total.js";
import { readFileSync } from "node:fs";
export const text = readFileSync(total, "utf8");
