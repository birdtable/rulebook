export const copy = (all: string[], into: Set<string>) => {
  for (const value of all) {
    into.add(value);
  }
};
