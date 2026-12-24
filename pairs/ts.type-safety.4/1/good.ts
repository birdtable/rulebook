import { userSchema } from "./user-schema.js";

declare const body: string;
export const user = userSchema.parse(JSON.parse(body));
