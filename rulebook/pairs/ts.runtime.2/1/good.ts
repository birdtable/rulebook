import { domainToASCII } from "node:url";
import punycode from "punycode/";

export const host = (name: string): string => domainToASCII(name);
export const label = (name: string): string => punycode.encode(name);
