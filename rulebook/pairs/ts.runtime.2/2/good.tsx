import { domainToASCII } from "node:url";

export const Host = ({ name }: { name: string }) => <span>{domainToASCII(name)}</span>;
