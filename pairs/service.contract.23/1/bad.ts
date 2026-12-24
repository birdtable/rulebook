export const addAll = async (items: Item[]) => {
  for (const item of items) await add(item);
  return { ok: true };
};
