import { toASCII } from "node:punycode";

export const host = (name: string): string => toASCII(name);
