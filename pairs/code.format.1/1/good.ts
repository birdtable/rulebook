import { readFileSync } from "node:fs";
import { total } from "./total.js";
export const text = readFileSync(total, "utf8");
