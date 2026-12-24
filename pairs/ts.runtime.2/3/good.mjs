import { domainToASCII } from "node:url";

export const host = (name) => domainToASCII(name);
