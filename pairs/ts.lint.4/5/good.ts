import { z } from "zod";
const s = z.string();
export function f(v: unknown): string { return s.parse(v); }
