import { z } from "zod";
export function f(v: unknown): string { const s = z.string(); return s.parse(v); }
