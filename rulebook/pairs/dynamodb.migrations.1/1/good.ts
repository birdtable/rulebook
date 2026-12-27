export const toUser = (item: Item) => ({
  name: item.displayName?.S ?? item.name.S,
});
