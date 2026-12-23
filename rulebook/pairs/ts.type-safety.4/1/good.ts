import { userSchema } from "./user-schema";

declare const body: string;
export const user = userSchema.parse(JSON.parse(body));
