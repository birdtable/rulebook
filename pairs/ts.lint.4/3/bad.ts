import { z } from "zod";
export const s = z.object({ a: z.string() }).strict();
