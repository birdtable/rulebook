import { z } from "zod";
export const s = z.string().refine((v) => v.length > 0);
