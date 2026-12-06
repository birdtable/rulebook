import { z } from "zod";
export const s = z.string().refine((v) => { if (!v) throw new Error("empty"); return true; });
