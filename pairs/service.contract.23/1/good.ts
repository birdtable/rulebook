export const addAll = (items: Item[]) => Promise.all(items.map((item) => add(item).then(
  () => ({ id: item.id, ok: true }),
  () => ({ id: item.id, ok: false }),
)));
