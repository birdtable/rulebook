export async function rename(id: string, name: string) {
  await db.update(orders).set({ name, createdAt: new Date() }).where(eq(orders.id, id));
}
