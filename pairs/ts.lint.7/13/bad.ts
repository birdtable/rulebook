export const copy = (all: string[], into: Set<string>) => {
  for (let i = 0; i < all.length; i++) {
    into.add(all[i]);
  }
};
