export async function add(name: string) {
  await db.insert(orders).values({ name, createdAt: new Date() });
  seen.set(name, { createdAt: new Date() });
  await db.update(orders).set({ name, updatedAt: new Date() });
}
