const { toASCII } = await import("node:punycode");

export const host = (name) => toASCII(name);
