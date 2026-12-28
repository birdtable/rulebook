import { toASCII } from "node:punycode";

export const Host = ({ name }: { name: string }) => <span>{toASCII(name)}</span>;
