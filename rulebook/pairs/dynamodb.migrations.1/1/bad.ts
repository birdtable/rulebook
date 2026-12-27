export const toUser = (item: Item) => ({
  name: item.displayName.S, // renamed; old items have `name`
});
