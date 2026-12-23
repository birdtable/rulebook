export const a = publicEntry({ originCheck: "enforce" });
export const b = publicEntry({ originCheck: "enforce" as const });
export const c = { originChecker: makeChecker() };
