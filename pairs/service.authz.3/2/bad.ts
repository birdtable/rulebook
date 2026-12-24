export async function create(req: Request) {
  const { actorId, total } = req.body;
  return orders.insert({ total, createdBy: actorId });
}
