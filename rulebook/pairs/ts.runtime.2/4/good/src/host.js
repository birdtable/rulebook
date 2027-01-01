import { domainToASCII } from "node:url";
import punycode from "punycode/";

export const host = (name) => punycode.encode(domainToASCII(name));
