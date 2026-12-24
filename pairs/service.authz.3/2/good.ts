export async function create(req: Request, who: Identity) {
  const { total } = req.body;
  return orders.insert({ total, createdBy: who.subject });
}
