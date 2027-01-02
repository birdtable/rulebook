import { isDuplicate } from "../toolkit/errors";

export const taken = (e: unknown) => isDuplicate(e);
